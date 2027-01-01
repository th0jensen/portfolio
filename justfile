mod backend
mod frontend
mod cli

lint: backend::lint frontend::lint cli::lint
build: frontend::build backend::build

# Rebuild the handmade Blood automata WASM from ../automata.blood.
blood-wasm:
    #!/usr/bin/env bash
    set -euo pipefail
    blood_bin="${BLOOD_BIN:-$HOME/.blood/toolchains/v0.0.28/blood}"
    if [ ! -x "$blood_bin" ]; then
        echo "Blood 0.0.28 is required to compile automata.blood" >&2
        exit 1
    fi
    (
        cd ../automata.blood
        PATH="$(dirname "$blood_bin"):$PATH" just wasm
    )
    mkdir -p automaton
    cp ../automata.blood/automata.wasm automaton/automata.wasm

dev: frontend::dev backend::dev
init: frontend::init
install: frontend::install
clean: backend::clean cli::clean
ci: lint test build

# Only rebuilds the frontend renderer if it isn't already there; the
# real-renderer smoke test just needs the binary to exist, not to be fresh.
test:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -x frontend/dist/renderer ]; then
        just frontend::build
    fi
    just frontend::test
    just backend::test

# Rerun the Compare tab benchmarks with a local copy of the Haskell assets.
automata-bench:
    #!/usr/bin/env bash
    set -euo pipefail
    blood_bin="${BLOOD_BIN:-$HOME/.blood/toolchains/v0.0.28/blood}"
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    cp -R ../automata.blood/{package.blood,package.lock,src,justfile} "$tmp/"
    cp frontend/bench/adapter.blood "$tmp/src/client/"
    sed -i 's/symbols: \[/symbols: ["bench_open", "bench_row", "bench_step", "bench_close", /' "$tmp/package.blood"
    (cd "$tmp" && PATH="$(dirname "$blood_bin"):$PATH" just wasm)
    cd frontend
    deno run --frozen --allow-read --allow-sys=cpus --allow-write=src/lib/automata_bench.json bench/run.ts "$tmp/automata.wasm"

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

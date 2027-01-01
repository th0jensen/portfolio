type Props = {
  class?: string;
};

export default function BloodMark({ class: className = 'h-4 w-[0.7rem]' }: Props) {
  return (
    <svg
      xmlns='http://www.w3.org/2000/svg'
      viewBox='368 300 288 376'
      aria-hidden='true'
      class={className}
      fill='currentColor'
    >
      <path d='M494.75 307.36a20 20 0 0 1 34.5 0L648.24 510a158 158 0 1 1-272.48 0Z' />
    </svg>
  );
}

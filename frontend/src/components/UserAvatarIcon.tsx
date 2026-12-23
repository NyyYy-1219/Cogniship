interface UserAvatarIconProps {
  className?: string;
}

/** 默认人物头像：未上传头像时使用，避免用单个文字充当头像。 */
export default function UserAvatarIcon({ className }: UserAvatarIconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="8" r="3.4" />
      <path d="M5.2 20.2c.3-3.6 3-5.9 6.8-5.9s6.5 2.3 6.8 5.9H5.2Z" />
    </svg>
  );
}

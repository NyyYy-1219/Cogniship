/**
 * Ink Switch —— 适配自 UI Moments（MIT，guanmo-ai）
 * https://github.com/guanmo-ai/ui-moments
 * 圆形裁剪的墨色填充 + 滑块回弹 + 内圈收缩 + 水滴散开。
 */
interface MomentsInkSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  labelOn: string;
  labelOff: string;
}

export default function MomentsInkSwitch({
  checked,
  onChange,
  label,
  labelOn,
  labelOff,
}: MomentsInkSwitchProps) {
  return (
    <div className="shz-ink-switch">
      <span className={`shz-ink-switch__label${checked ? '' : ' is-active'}`}>
        {labelOff}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={`${label}：${checked ? labelOn : labelOff}`}
        className="shz-ink"
        onClick={() => onChange(!checked)}
      >
        <span className="shz-ink__fill" aria-hidden="true" />
        <span className="shz-ink__splash" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="shz-ink__knob" aria-hidden="true" />
      </button>
      <span className={`shz-ink-switch__label${checked ? ' is-active' : ''}`}>
        {labelOn}
      </span>
    </div>
  );
}

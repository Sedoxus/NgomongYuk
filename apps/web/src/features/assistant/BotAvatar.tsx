import type { BotMode } from './botMode';
import './bot-avatar.css';

type BotAvatarProps = {
  mode: BotMode;
  /** `stage` menyesuaikan ukuran layar pemesanan; `compact` untuk layar mini. */
  size?: 'stage' | 'compact';
};

/**
 * Maskot asisten. Semua gerakan ada di bot-avatar.css dan dipilih lewat
 * `data-mode`, jadi tampilan bisa diganti (mis. aset 3D) tanpa menyentuh
 * logika penentu mode.
 */
export function BotAvatar({ mode, size = 'stage' }: BotAvatarProps) {
  return (
    <div className={size === 'compact' ? 'bot-box bot-box--compact' : 'bot-box'} aria-hidden="true">
      <div className="bot" data-mode={mode}>
        <div className="bot-halo" />
        <div className="bot-ring" />
        <div className="bot-ring" />
        <div className="bot-pedestal" />
        <div className="bot-shadow" />
        <div className="bot-float">
          <div className="bot-enter">
            <div className="bot-tilt">
              <span className="bot-question">?</span>
              <div className="bot-antenna">
                <span className="bot-tip" />
              </div>
              <div className="bot-head">
                <span className="bot-ear bot-ear--left" />
                <span className="bot-ear bot-ear--right" />
                <span className="bot-cap" />
                <div className="bot-visor">
                  <span className="bot-glare" />
                  <div className="bot-eyes">
                    <span className="bot-eye" />
                    <span className="bot-eye" />
                  </div>
                  <div className="bot-mouth">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                    <span className="bot-smile" />
                  </div>
                </div>
              </div>
              <div className="bot-neck" />
              <div className="bot-body">
                <span className="bot-arm bot-arm--left" />
                <span className="bot-arm bot-arm--right" />
                <span className="bot-core" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { ArrowRight, Check, FolderOpen, Images, QrCode, ShieldCheck, Sparkles, Wifi } from 'lucide-react';
import { useApp } from '../lib/state';
import { Wordmark } from './Wordmark';
import { validateBrandName } from '../../electron/shared/brand';

const STEPS = ['Chào mừng', 'Kho ảnh', 'Thương hiệu', 'Sẵn sàng'];

export function Onboarding() {
  const { brand, settings, applySettings, setShowOnboarding, toast, stats, navigate } = useApp();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(settings.brand.name);
  const [storage, setStorage] = useState(settings.storage.root);
  const [busy, setBusy] = useState(false);

  const finish = async () => {
    setBusy(true);
    try {
      const check = validateBrandName(name);
      const next = await window.hh.settings.update({
        brand: { name: check.value },
        firstRun: { completed: true },
      });
      applySettings(next);
      setShowOnboarding(false);
      toast('success', 'Mọi thứ đã sẵn sàng. Chúc tiệm đông khách!');
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const skip = async () => {
    const next = await window.hh.settings.update({ firstRun: { completed: true } });
    applySettings(next);
    setShowOnboarding(false);
  };

  return (
    <div className="overlay" style={{ background: 'rgba(8,7,5,.55)' }}>
      <div className="onboarding">
        <div className="onboarding-art">
          <Wordmark name={name || brand.name} size={34} onDark />
          <div className="steps">
            {STEPS.map((label, i) => (
              <div key={label} className={i === step ? 'active' : i < step ? 'done' : ''}>
                <i>{i < step ? <Check size={10} /> : i + 1}</i>
                {label}
              </div>
            ))}
          </div>
          <p>
            Ảnh của khách được lưu ngay trên máy của tiệm.
            <br />
            Không cloud, không phí hằng tháng, không mất ảnh.
          </p>
        </div>
        <div className="onboarding-body">
          {step === 0 && (
            <>
              <div className="pill gold" style={{ alignSelf: 'flex-start', marginBottom: 14 }}>
                <Sparkles size={13} /> Thiết lập lần đầu
              </div>
              <h2>Chào mừng đến với {brand.full}</h2>
              <p>
                Chỉ mất vài phút để thiết lập. Khách của bạn sẽ quét mã QR, nhập số điện thoại và gửi ảnh — tất cả trong mạng Wi-Fi của tiệm.
              </p>
              <div className="check-list">
                <div className="check-item">
                  <Check size={15} /> Ảnh gốc được giữ nguyên chất lượng, kể cả HEIC từ iPhone.
                </div>
                <div className="check-item">
                  <Check size={15} /> Tự nhận diện khách quen theo số điện thoại.
                </div>
                <div className="check-item">
                  <Check size={15} /> Thông báo ảnh mới ngay trên màn hình desktop.
                </div>
                <div className="check-item">
                  <Check size={15} /> Dữ liệu nằm trên máy của tiệm, không gửi lên cloud.
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h2>Chọn nơi lưu ảnh</h2>
              <p>Nên chọn ổ đĩa còn nhiều dung lượng. Ảnh sẽ được sắp xếp theo ngày, khách hàng và từng lượt gửi.</p>
              <div className="field">
                <label>Thư mục lưu ảnh</label>
                <div className="row">
                  <input className="input mono" value={storage} readOnly />
                  <button
                    className="btn"
                    onClick={async () => {
                      const path = await window.hh.settings.chooseStorage();
                      if (path) {
                        setStorage(path);
                        toast('success', 'Đã chọn thư mục lưu ảnh.');
                      }
                    }}
                  >
                    <FolderOpen size={15} /> Chọn
                  </button>
                </div>
                <span className="hint">Bạn vẫn có thể mở thư mục này bằng Windows Explorer và thêm/xoá ảnh như bình thường.</span>
              </div>
              <div className="info-box" style={{ marginTop: 18 }}>
                Cấu trúc: <span className="mono">ngày / tên-khách_sđt / giờ_mã-lượt / ảnh.jpg</span>
              </div>
              <div className="row" style={{ marginTop: 18, color: 'var(--muted)', fontSize: 12 }}>
                <Images size={16} /> Còn trống {Math.round(stats.storage.freeBytes / 1024 ** 3)} GB
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2>Đặt tên thương hiệu</h2>
              <p>Phần tên có thể đổi bất cứ lúc nào trong Cài đặt. Hậu tố HUB màu vàng giữ nhận diện thương hiệu.</p>
              <div className="field">
                <label>Tên của tiệm</label>
                <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={brand.defaultName} />
                <span className="hint">{validateBrandName(name).ok ? 'Tên hợp lệ.' : validateBrandName(name).error}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', padding: '30px 0', background: 'var(--surface-2)', borderRadius: 16, marginTop: 18 }}>
                <Wordmark name={validateBrandName(name).ok ? validateBrandName(name).value : brand.defaultName} size={46} />
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h2>Sẵn sàng nhận ảnh</h2>
              <p>Kiểm tra nhanh các điều kiện để khách kết nối và gửi ảnh thuận lợi.</p>
              <div className="check-list">
                <div className="check-item">
                  {stats.network.serverRunning ? <ShieldCheck size={15} /> : <Wifi size={15} style={{ color: 'var(--gold)' }} />}
                  Customer Web {stats.network.serverRunning ? 'đang chạy' : 'chưa chạy'} · {stats.network.accessUrls[0] ?? 'chưa có địa chỉ'}
                </div>
                <div className="check-item">
                  {stats.network.httpsSecure ? <ShieldCheck size={15} /> : <ShieldCheck size={15} style={{ color: 'var(--gold)' }} />}
                  HTTPS {stats.network.httpsSecure ? 'hợp lệ cho iPhone' : 'chưa hợp lệ — cần tên miền + Let\'s Encrypt'}
                </div>
                <div className="check-item">
                  <QrCode size={15} /> {settings.qr.ssid ? `Wi-Fi đã đặt: ${settings.qr.ssid}` : 'Chưa nhập Wi-Fi cho bảng QR'}
                </div>
              </div>
              {!stats.network.httpsSecure && (
                <div className="warn-box" style={{ marginTop: 16 }}>
                  <ShieldCheck size={15} />
                  <span>Bạn vẫn có thể dùng thử ngay. Trước khi cho khách dùng thật, hãy cấu hình HTTPS trong Cài đặt → HTTPS.</span>
                </div>
              )}
              <div className="row" style={{ marginTop: 18 }}>
                <button
                  className="btn"
                  onClick={async () => {
                    const next = await window.hh.settings.update({ firstRun: { completed: true } });
                    applySettings(next);
                    setShowOnboarding(false);
                    navigate('settings');
                  }}
                >
                  Mở cài đặt HTTPS
                </button>
              </div>
            </>
          )}

          <div className="onboarding-foot">
            <div className="dots">
              {STEPS.map((_, i) => (
                <i key={i} className={i === step ? 'active' : ''} />
              ))}
            </div>
            <div className="row">
              {step === 0 ? (
                <button className="btn btn-ghost" onClick={() => void skip()}>
                  Bỏ qua
                </button>
              ) : (
                <button className="btn btn-ghost" onClick={() => setStep((s) => Math.max(0, s - 1))}>
                  Quay lại
                </button>
              )}
              {step < STEPS.length - 1 ? (
                <button className="btn btn-primary" onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>
                  Tiếp tục <ArrowRight size={15} />
                </button>
              ) : (
                <button className="btn btn-gold" onClick={() => void finish()} disabled={busy}>
                  {busy ? 'Đang lưu…' : 'Bắt đầu nhận ảnh'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

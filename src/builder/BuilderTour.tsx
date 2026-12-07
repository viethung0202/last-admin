import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { lang } from '../lib/i18n'

// Step-by-step tour of the page editor: dims the screen, cuts a hole around one real part of the UI and explains it.
// Opened from the "Guide" button and once automatically on the first visit. The full manual is the Guide tab (#/help).
// ponytail: text per language here instead of t() keys; it is one long block only this tour uses.
type Step = { target?: () => Element | null; vi: [string, string]; en: [string, string] }
// first match that is on screen (Puck keeps hidden copies of some panels)
const visible = (sel: string) => [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 0)
const q = (sel: string) => () => visible(sel)[0] ?? null
// Puck's CSS-module classes keep their readable prefix (_PuckCanvas-root_xxxx); the hash part changes between versions
const puck = (name: string) => q(`[class*="_${name}_"]`)
const lastOf = (name: string) => () => visible(`[class*="_${name}_"]`).pop() ?? null

const STEPS: Step[] = [
  {
    vi: ['Chào mừng đến trình sửa trang', 'Mình sẽ chỉ qua từng vùng của màn hình, mất khoảng một phút. Bấm «Tiếp» hoặc phím →, bấm Esc để thoát bất cứ lúc nào.'],
    en: ['Welcome to the page editor', 'A one-minute walk through each part of the screen. Press «Next» or →, Esc to leave at any time.'],
  },
  {
    target: puck('PuckLayout-nav'),
    vi: ['Thanh công cụ bên trái', '«Khối»: danh sách khối để thêm. «Bố cục»: toàn bộ khối của trang dạng cây. «Thư viện»: mẫu dựng sẵn và khối bạn đã lưu. «Trợ lý AI»: nói bằng lời để AI sửa cả trang.'],
    en: ['Left toolbar', '«Blocks»: what you can add. «Outline»: every block of the page as a tree. «Library»: ready-made patterns and blocks you saved. «AI assistant»: tell the AI in words what to change.'],
  },
  {
    target: puck('PuckPluginTab'),
    vi: ['Thêm khối', 'Kéo một ô và thả vào trang ở giữa, thả giữa hai khối để chèn vào đó. Muốn chia cột: thả «Bố cục cột», rồi kéo Tiêu đề, Nút, Ảnh… vào từng cột.'],
    en: ['Add blocks', 'Drag a tile and drop it on the page, between two blocks to insert it there. For columns: drop a «Columns layout», then drag Heading, Button, Image… into each column.'],
  },
  {
    target: puck('PuckCanvas-root'),
    vi: ['Trang đang sửa', 'Bấm một khối để chọn nó. Bấm thẳng vào chữ để gõ. Thanh đen trên khối đang chọn: kéo để đổi chỗ, nhân bản, xoá. Ảnh có nút «Đổi ảnh». Lỡ tay thì Ctrl+Z.'],
    en: ['The page', 'Click a block to select it. Click any text to type. The dark bar on the selected block: drag to move, duplicate, delete. Images have a «Change image» button. Ctrl+Z undoes.'],
  },
  {
    target: lastOf('Sidebar'),
    vi: ['Cài đặt', 'Đang chọn khối: các trường của khối đó (ảnh, link, số cột…) và nhóm «Kiểu» ở cuối: nền, khoảng cách, hiệu ứng xuất hiện, ẩn trên điện thoại. Không chọn gì: cài đặt cả trang (màu, font, ảnh nền, 3D, SEO).'],
    en: ['Settings', 'With a block selected: its fields (image, link, columns…) and the «Style» group at the bottom: background, spacing, entrance animation, hide on phones. Nothing selected: the whole page (colours, fonts, background image, 3D, SEO).'],
  },
  {
    target: puck('SidebarSection-title'),
    vi: ['Về cài đặt trang', 'Khi đang chọn một khối, bấm chữ «Trang» ở đây (hoặc bấm ra vùng trống ngoài các khối) để quay về cài đặt cả trang.'],
    en: ['Back to page settings', 'While a block is selected, click «Page» here (or an empty area outside the blocks) to get back to the whole-page settings.'],
  },
  {
    target: q('.ai-section'),
    vi: ['AI viết giúp', 'Không chọn khối: chọn loại khối, mô tả nội dung, AI tạo khối mới ở cuối trang. Chọn Banner chính, Thanh thông báo, Đoạn văn, Thẻ hoặc Ảnh kèm chữ: AI viết lại khối đó.'],
    en: ['Let AI write', 'Nothing selected: pick a block type, describe it, the AI adds it at the end. Select a Hero, Announcement banner, Rich text, Card or Image with text: the AI rewrites it.'],
  },
  {
    target: puck('ViewportControls-actionsInner'),
    vi: ['Xem trên điện thoại', 'Ba nút đầu đổi khung xem: điện thoại, máy tính bảng, máy tính. Kính lúp để phóng to, thu nhỏ. Hơn nửa khách xem bằng điện thoại, nhớ kiểm tra trước khi xuất bản.'],
    en: ['Check on phones', 'The first three buttons switch phone, tablet and desktop. The magnifiers zoom. Most shoppers browse on phones, check before you publish.'],
  },
  {
    target: q('.save-status'),
    vi: ['Tự lưu', 'Bản nháp tự lưu 2 giây sau lần sửa cuối, Ctrl+S để lưu ngay. Bản nháp chỉ bạn thấy, khách chưa thấy.'],
    en: ['Autosave', 'The draft saves 2 seconds after your last edit, Ctrl+S saves now. Only you see the draft.'],
  },
  {
    target: q('.history-select'),
    vi: ['Lịch sử', 'Mỗi lần xuất bản là một phiên bản. Chọn một phiên bản cũ để đưa nó về bản nháp, rồi xuất bản lại nếu muốn quay về.'],
    en: ['History', 'Every publish is a version. Pick an old one to load it into the draft, then publish it to roll back.'],
  },
  {
    target: q('.view-customer'),
    vi: ['Xem như khách hàng', 'Nút này mở cửa hàng ở tab mới, đúng như khách thấy: đó là bản đã xuất bản, không phải bản nháp.'],
    en: ['View as customer', 'This button opens the store in a new tab as shoppers see it: the published version, not the draft.'],
  },
  {
    target: q('.publish-btn'),
    vi: ['Xuất bản', 'Khi đã ưng, bấm «Xuất bản» để khách thấy thay đổi. Header và footer trên cửa hàng tự đổi theo màu, font của trang.'],
    en: ['Publish', 'Happy with it? «Publish» makes it live. In the store, the header and footer follow the page colours and fonts.'],
  },
  {
    target: q('.guide-btn'),
    vi: ['Xong rồi!', 'Bấm nút này để xem lại hướng dẫn. Tài liệu đầy đủ, có hình từng bước (tạo trang, AI, trang sản phẩm, header/footer…), ở tab «Hướng dẫn».'],
    en: ['All done!', 'This button replays the tour. The full manual with step-by-step pictures (new pages, AI, product pages, header/footer…) is in the «Guide» tab.'],
  },
]

const SEEN = 'hula.builder.guideSeen'
export function tourSeen() {
  try {
    return localStorage.getItem(SEEN) === '1'
  } catch {
    return true // storage blocked: don't start the tour on every visit
  }
}

const CARD_W = 340
const PAD = 6
export function BuilderTour({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const step = STEPS[i]
  const [title, text] = step[lang]
  const last = i === STEPS.length - 1

  const close = useCallback(() => {
    try {
      localStorage.setItem(SEEN, '1')
    } catch {
      // per-browser convenience only
    }
    onClose()
  }, [onClose])

  // find the step's element (a missing one -> the card sits in the middle), keep the hole on it while things move
  useLayoutEffect(() => {
    const el = step.target?.()
    if (!el) return setRect(null)
    const r = el.getBoundingClientRect()
    if (r.top < 0 || r.bottom > innerHeight) el.scrollIntoView({ block: 'nearest' })
    const measure = () => setRect(el.getBoundingClientRect())
    measure()
    addEventListener('resize', measure)
    addEventListener('scroll', measure, true)
    return () => {
      removeEventListener('resize', measure)
      removeEventListener('scroll', measure, true)
    }
  }, [step])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowRight' || e.key === 'Enter') (last ? close() : setI(i + 1))
      else if (e.key === 'ArrowLeft' && i > 0) setI(i - 1)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [i, last, close])

  // card: below the hole, else above, else beside it, else centred
  let pos: CSSProperties = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
  if (rect) {
    const left = Math.min(Math.max(rect.left, 16), innerWidth - CARD_W - 16)
    if (innerHeight - rect.bottom > 240) pos = { left, top: rect.bottom + 14 }
    else if (rect.top > 240) pos = { left, bottom: innerHeight - rect.top + 14 }
    else if (innerWidth - rect.right > CARD_W + 30) pos = { left: rect.right + 14, top: Math.max(16, Math.min(rect.top, innerHeight - 260)) }
    else if (rect.left > CARD_W + 30) pos = { left: rect.left - CARD_W - 14, top: Math.max(16, Math.min(rect.top, innerHeight - 260)) }
  }
  const vi = lang === 'vi'
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect ? (
        <div className="tour-hole" style={{ left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }} />
      ) : (
        <div className="tour-dim" />
      )}
      <div className="tour-card" style={{ ...pos, width: CARD_W }}>
        <div className="tour-count">{i + 1} / {STEPS.length}</div>
        <h3 id="tour-title">{title}</h3>
        <p>{text}</p>
        <div className="tour-dots" aria-hidden>
          {STEPS.map((_, k) => (
            <span key={k} className={k === i ? 'on' : ''} />
          ))}
        </div>
        <div className="tour-actions">
          <button type="button" className="link" onClick={close}>
            {vi ? 'Bỏ qua' : 'Skip'}
          </button>
          <span />
          {i > 0 && !last ? (
            <button type="button" className="secondary" onClick={() => setI(i - 1)}>
              {vi ? 'Quay lại' : 'Back'}
            </button>
          ) : null}
          {last ? (
            <>
              <a className="btn secondary" href="#/help" onClick={close}>
                {vi ? 'Mở tài liệu' : 'Open the manual'}
              </a>
              <button type="button" onClick={close} autoFocus>
                {vi ? 'Xong' : 'Done'}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setI(i + 1)} autoFocus>
              {vi ? 'Tiếp' : 'Next'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

import { useEffect, useRef } from 'react'
import { lang } from '../lib/i18n'

// Short how-to for the page editor: opened from the "Guide" button, and once automatically on the first visit.
// ponytail: the text lives here per language instead of t() keys, it is one long block that only this dialog uses.
type Topic = { title: string; steps: string[] }
const GUIDE: Record<'vi' | 'en', { title: string; intro: string; close: string; topics: Topic[] }> = {
  vi: {
    title: 'Hướng dẫn sửa trang',
    intro: 'Màn hình chia 3 phần: bên trái là các khối, ở giữa là trang đang sửa, bên phải là cài đặt của khối đang chọn.',
    close: 'Đã hiểu',
    topics: [
      { title: '1. Thêm khối', steps: [
        'Kéo một ô ở danh sách bên trái thả vào trang ở giữa.',
        'Muốn chia cột: thả khối «Bố cục cột», chọn 1–4 cột, rồi kéo Tiêu đề, Nút, Ảnh… vào từng cột.',
        'Tab «Bố cục» bên trái cho xem toàn bộ khối dạng cây, kéo ở đó để đổi thứ tự cho nhanh.',
      ] },
      { title: '2. Sửa nội dung', steps: [
        'Bấm thẳng vào chữ trên trang để gõ, kể cả từng dòng câu hỏi, con số, lời khen.',
        'Ảnh, link, số cột… sửa ở bảng bên phải sau khi bấm chọn khối.',
        'Thanh nhỏ trên khối đang chọn: kéo để đổi chỗ, Nhân bản, Xóa. Lỡ tay thì Ctrl+Z.',
      ] },
      { title: '3. Kiểu của từng khối', steps: [
        'Mở nhóm «Kiểu» ở cuối bảng phải: nền, khoảng cách, căn chữ, độ rộng.',
        '«Hiệu ứng xuất hiện»: mờ dần, trượt lên… và 3 hiệu ứng 3D Lật lên, Đung đưa, Chiều sâu.',
        'Khối Ảnh có thêm «Hiệu ứng 3D»: nghiêng theo chuột, lơ lửng, xoay khi cuộn.',
      ] },
      { title: '4. Giao diện cả trang', steps: [
        'Bấm ra vùng trống ngoài các khối (hoặc chữ «Trang» trên bảng phải) để mở cài đặt trang.',
        'Chọn bảng màu, màu thương hiệu, font, bo góc, kiểu nút. Để trống thì theo bảng màu.',
        '«Ảnh nền (cả trang)»: tải ảnh lên, chọn lớp phủ Đậm nếu chữ khó đọc. Bật «Hiệu ứng 3D» để thẻ nghiêng theo chuột.',
        'Trên cửa hàng, header và footer tự đổi theo giao diện của trang.',
      ] },
      { title: '5. Điện thoại', steps: [
        'Nút điện thoại / máy tính bảng / máy tính phía trên trang để xem thử từng cỡ màn hình.',
        'Trong «Kiểu» có căn chữ, khoảng cách, cỡ chữ riêng cho điện thoại và «Ẩn trên» điện thoại hoặc máy tính.',
      ] },
      { title: '6. Nhờ AI viết', steps: [
        'Bỏ chọn khối, dùng ô «Tạo khối bằng AI» ở đầu bảng phải: chọn loại khối, mô tả nội dung, khối mới thêm vào cuối trang.',
        'Chọn một Banner chính, Thanh thông báo, Đoạn văn, Thẻ hoặc Ảnh kèm chữ để «Viết lại bằng AI». Không ưng thì Ctrl+Z.',
        'Cả trang chủ: tab «Trang» phía trên, mô tả cửa hàng vào ô «Tạo trang chủ bằng AI».',
      ] },
      { title: '7. Lưu, xuất bản, SEO', steps: [
        'Nháp tự lưu sau 2 giây, Ctrl+S để lưu ngay. Khách chỉ thấy thay đổi khi bấm «Xuất bản».',
        '«Lịch sử» để quay lại bản cũ, «Xem như khách hàng» để mở bản đã xuất bản.',
        'Trong cài đặt trang có tiêu đề, mô tả và ảnh chia sẻ cho Google/Facebook, kèm ô xem trước.',
      ] },
    ],
  },
  en: {
    title: 'How to edit a page',
    intro: 'Left: blocks to add. Middle: the page you are editing. Right: settings of the selected block.',
    close: 'Got it',
    topics: [
      { title: '1. Add blocks', steps: [
        'Drag a tile from the left list onto the page.',
        'For columns: drop a «Columns layout», pick 1–4 columns, then drag Heading, Button, Image… into each column.',
        'The «Outline» tab on the left shows every block as a tree; drag there to reorder quickly.',
      ] },
      { title: '2. Edit content', steps: [
        'Click any text on the page and type, including FAQ rows, numbers and quotes.',
        'Images, links, column counts… are in the right panel once a block is selected.',
        'The small bar on the selected block: drag to move, Duplicate, Delete. Ctrl+Z undoes.',
      ] },
      { title: '3. Block style', steps: [
        'Open «Style» at the bottom of the right panel: background, spacing, alignment, width.',
        '«Entrance animation»: fade, slide up… and three 3D ones: Flip-up, Swing, Depth.',
        'The Image block also has «3D effect»: tilt toward the mouse, float, turn while scrolling.',
      ] },
      { title: '4. Whole-page look', steps: [
        'Click an empty area outside the blocks (or «Page» above the right panel) to open the page settings.',
        'Pick the palette, brand colour, fonts, corners, button shape. Empty means the palette decides.',
        '«Background image (whole page)»: upload one, use the Strong veil if text is hard to read. Turn on «3D effects» to tilt cards.',
        'In the store, the header and footer follow the page look.',
      ] },
      { title: '5. Phones', steps: [
        'The phone / tablet / desktop buttons above the page preview each screen size.',
        '«Style» has phone-only alignment, spacing and text size, and «Hide on» phone or desktop.',
      ] },
      { title: '6. Let AI write', steps: [
        'With nothing selected, «Create a section with AI» at the top of the right panel: pick a block type, describe it, it is added at the end.',
        'Select a Hero, Announcement banner, Rich text, Card or Image with text to «Rewrite with AI». Ctrl+Z undoes it.',
        'A whole home page: the «Pages» tab at the top, describe the store under «Generate your home page with AI».',
      ] },
      { title: '7. Save, publish, SEO', steps: [
        'Drafts save 2 seconds after you stop, Ctrl+S saves now. Shoppers see changes only after «Publish».',
        '«History» restores an older version, «View as customer» opens the published page.',
        'Page settings hold the title, description and share image for Google/Facebook, with a preview.',
      ] },
    ],
  },
}

const SEEN = 'hula.builder.guideSeen'
export function guideSeen() {
  try {
    return localStorage.getItem(SEEN) === '1'
  } catch {
    return true // storage blocked: don't pop up on every visit
  }
}

export function BuilderGuide({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  const g = GUIDE[lang]
  function close() {
    try {
      localStorage.setItem(SEEN, '1')
    } catch {
      // per-browser convenience only
    }
    onClose()
  }
  return (
    <dialog ref={ref} className="quick-product builder-guide" onClose={close}>
      <h2>{g.title}</h2>
      <p className="muted">{g.intro}</p>
      <div className="builder-guide-grid">
        {g.topics.map((topic) => (
          <section key={topic.title}>
            <h3>{topic.title}</h3>
            <ul>
              {topic.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <form method="dialog">
        <button type="submit">{g.close}</button>
      </form>
    </dialog>
  )
}

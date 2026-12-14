import { lang } from '../lib/i18n'

// Merchant manual for the Page Builder (tab "Guide", #/help). Pictures: public/help/*.jpg, real screenshots
// of the editor (re-take them when the UI changes). The editor's step-by-step tour links here.
// ponytail: text per language in this file instead of t() keys; it is long prose only this page uses.
type Text = { title: string; intro?: string; steps: string[]; tips?: string[] }
type Chapter = { id: string; img?: string; vi: Text; en: Text }

const CHAPTERS: Chapter[] = [
  {
    id: 'start',
    img: 'editor',
    vi: {
      title: 'Làm quen với Page Builder',
      intro: 'Page Builder là nơi bạn thiết kế các trang của cửa hàng online bằng kéo thả, không cần biết code.',
      steps: [
        'Bấm biểu tượng Page Builder ở thanh bên trái admin. Phía trên có các tab: «Trình chỉnh sửa» (sửa trang), «Trang» (danh sách trang), «Giao diện» (logo, menu, màu chung), «Ứng dụng» (khối từ ứng dụng ngoài) và «Hướng dẫn» (tài liệu này).',
        'Tab «Trình chỉnh sửa» mở trang chủ. Đổi sang trang khác bằng ô chọn trang trên thanh công cụ.',
        'Màn hình chia 3 phần: bên trái là công cụ (Khối, Bố cục, Thư viện, Trợ lý AI), ở giữa là trang đang sửa, bên phải là cài đặt.',
        'Lần đầu mở trình sửa, hướng dẫn từng bước tự chạy. Muốn xem lại, bấm nút dấu hỏi (?) trên thanh công cụ.',
      ],
    },
    en: {
      title: 'Getting started',
      intro: 'The Page Builder is where you design your online store pages with drag and drop, no code needed.',
      steps: [
        'Click the Page Builder icon in the admin sidebar. The tabs at the top: «Editor» (edit a page), «Pages» (all pages), «Theme» (logo, menu, shared colours), «Apps» (blocks from other apps) and «Guide» (this manual).',
        '«Editor» opens the home page. Switch pages with the page picker in the toolbar.',
        'The screen has three parts: tools on the left (Blocks, Outline, Library, AI assistant), the page in the middle, settings on the right.',
        'The first time you open the editor a step-by-step tour runs. Replay it with the question-mark (?) button in the toolbar.',
      ],
    },
  },
  {
    id: 'pages',
    img: 'pages',
    vi: {
      title: 'Tạo trang mới',
      steps: [
        'Vào tab «Trang».',
        'Gõ tên vào ô «Tiêu đề trang mới», ví dụ «Giới thiệu». Nếu có mẫu, chọn ở ô bên cạnh, để «Trang trống» là bắt đầu từ trang trắng.',
        'Chọn «Ngành hàng (gợi ý phong cách)», ví dụ «Quán cà phê»: phong cách, bảng màu và font tự điền theo ngành. Vẫn đổi riêng «Phong cách» và «Bảng màu» được; để trống là theo mẫu.',
        'Bấm «Thêm trang». Trang mới mở ngay trong trình sửa.',
        'Chưa có trang chủ: bấm «Tùy chỉnh trang chủ» để có trang chủ dựng sẵn rồi sửa tiếp.',
        'Mỗi dòng trong danh sách có «Sửa» và «Xóa».',
      ],
      tips: [
        'Trang mới là bản nháp, khách chưa thấy cho đến khi bạn bấm «Xuất bản».',
        'Địa chỉ trang có dạng #/pages/gioi-thieu. Thêm link này vào menu ở tab «Giao diện» hoặc vào header kéo thả để khách tìm thấy.',
      ],
    },
    en: {
      title: 'Create a page',
      steps: [
        'Open the «Pages» tab.',
        'Type a name in «New page title», e.g. «About us». If templates exist, pick one next to it; «Blank page» starts empty.',
        'Pick «Industry (suggests a look)», e.g. «Coffee shop»: style, palette and font fill in for that trade. You can still change «Style» and «Palette»; empty keeps the template\'s.',
        'Click «Add page». The new page opens in the editor.',
        'No home page yet: «Customize home page» creates a ready-made one to edit.',
        'Every row in the list has «Edit» and «Delete».',
      ],
      tips: [
        'A new page is a draft: shoppers see it only after you «Publish».',
        'Its address looks like #/pages/about-us. Add it to the menu in «Theme» or to a drag-and-drop header so shoppers can find it.',
      ],
    },
  },
  {
    id: 'blocks',
    img: 'blocks',
    vi: {
      title: 'Thêm, sắp xếp và xoá khối',
      intro: 'Trang được ghép từ các khối: banner, đoạn văn, lưới sản phẩm, câu hỏi thường gặp…',
      steps: [
        'Mở tab «Khối» ở thanh bên trái. Khối chia nhóm: Cơ bản, Sản phẩm, Tương tác, 3D, Đầu & chân trang.',
        'Kéo một ô và thả vào trang. Vạch xanh cho biết khối sẽ nằm ở đâu.',
        'Cột bên (sidebar): thả «Bố cục có cột bên», kéo khối vào phần chính và cột bên; chọn cột bên trái/phải, độ rộng, đứng yên khi cuộn.',
        'Chia cột: thả «Bố cục cột», chọn số cột (1 đến 4) và tỉ lệ ở bảng phải, rồi kéo Tiêu đề, Đoạn văn, Nút, Ảnh… vào từng cột.',
        'Bấm một khối để chọn. Thanh đen trên khối: kéo tên khối để đổi chỗ, «Nhân bản», «Xóa».',
        'Tab «Bố cục» hiện toàn bộ khối dạng cây. Trang dài thì bấm và kéo ở đây nhanh hơn.',
        'Hoàn tác: Ctrl+Z hoặc mũi tên cạnh tên trang. Làm lại: Ctrl+Shift+Z.',
      ],
      tips: ['Mỗi trang tối đa 120 khối.'],
    },
    en: {
      title: 'Add, move and remove blocks',
      intro: 'A page is a stack of blocks: banners, text, product grids, FAQs…',
      steps: [
        'Open «Blocks» on the left. They are grouped: Basics, Products, Interactive, 3D, Header & footer.',
        'Drag a tile onto the page. The blue line shows where it lands.',
        'Sidebar: drop a «Sidebar layout» and drag blocks into the main part and the side column; pick left/right, width, stays in view when scrolling.',
        'Columns: drop a «Columns layout», set 1 to 4 columns and the ratio on the right, then drag Heading, Rich text, Button, Image… into each column.',
        'Click a block to select it. The dark bar on it: drag the name to move, «Duplicate», «Delete».',
        '«Outline» shows every block as a tree; on long pages, select and drag there.',
        'Undo: Ctrl+Z or the arrow next to the page name. Redo: Ctrl+Shift+Z.',
      ],
      tips: ['Up to 120 blocks per page.'],
    },
  },
  {
    id: 'edit',
    img: 'edit',
    vi: {
      title: 'Sửa chữ, ảnh, link và sản phẩm',
      steps: [
        'Chữ: bấm thẳng vào chữ trên trang rồi gõ. Áp dụng cho tiêu đề, đoạn văn, nút và từng dòng câu hỏi, con số, lời khen.',
        'Ảnh: bấm «Đổi ảnh» ngay trên ảnh (hoặc «Chọn…» cạnh ô ảnh ở bảng phải) để dán link, chọn ảnh sản phẩm, hoặc chọn ảnh mẫu theo loại cửa hàng (ảnh Unsplash miễn phí, cùng bộ AI dùng). «Tải ảnh lên» lấy ảnh từ máy.',
        'Link của nút: ở ô liên kết, chọn trong danh sách Trang / Bộ sưu tập / Sản phẩm, hoặc dán link ngoài https://… Link sai dạng sẽ có dòng báo đỏ.',
        'Đoạn văn dài (Đoạn văn, Ảnh kèm chữ, Thẻ, câu trả lời FAQ): **chữ đậm**, [chữ](liên kết), dòng bắt đầu bằng «- » thành danh sách. Trên trang sửa vẫn thấy dấu, khách thấy đã định dạng.',
        'Biểu tượng (Danh sách biểu tượng): bấm chọn trong bảng emoji. Ngày kết thúc (Đếm ngược): chọn ở lịch.',
        'Danh sách (câu hỏi, con số, lời khen, ảnh…): ở bảng phải bấm + để thêm dòng, kéo ⠿ để đổi thứ tự, mở một dòng để nhân bản hoặc xoá.',
        'Lưới sản phẩm: chọn danh mục, số lượng, số cột. Sản phẩm mới tự hiện, không phải sửa lại trang.',
        'Sửa sản phẩm ngay trên trang: rê chuột lên một sản phẩm và bấm «Sửa sản phẩm», hoặc «+ Thêm sản phẩm» ở cuối lưới.',
      ],
    },
    en: {
      title: 'Edit text, images, links and products',
      steps: [
        'Text: click the text on the page and type. Works for headings, paragraphs, buttons and each FAQ, number and quote row.',
        'Images: «Change image» on the image (or «Choose…» by an image field on the right) pastes a link, picks a product photo, or a sample photo for your kind of shop (free Unsplash photos, the set the AI uses). «Upload» takes a file from your computer.',
        'Links: pick from Pages / Collections / Products in the link field, or paste https://… for another site. A malformed link gets a red note.',
        'Long texts (Rich text, Image with text, Card, FAQ answers): **bold**, [words](link), lines starting with «- » become a list. The editor shows the marks; shoppers see the formatting.',
        'Icons (Icon list): pick from the emoji grid. End time (Countdown): pick it on the calendar.',
        'Lists (questions, numbers, quotes, images…): + adds a row, drag ⠿ to reorder, open a row to duplicate or delete it.',
        'Product grids: pick the collection, how many, how many columns. New products show up on their own.',
        'Edit products right on the page: hover a product and click «Edit product», or «+ Add product» after the grid.',
      ],
    },
  },
  {
    id: 'style',
    img: 'style',
    vi: {
      title: 'Kiểu và hiệu ứng của từng khối',
      steps: [
        'Chọn khối, kéo bảng phải xuống nhóm «Kiểu».',
        '«Khoảng cách trên», «Khoảng cách dưới», «Nền» (nền nhạt, màu nhấn, tối), «Căn chữ», «Độ rộng» (hẹp, toàn khung).',
        '«Hiệu ứng xuất hiện»: khối hiện ra khi khách cuộn tới. Có Mờ dần, Trượt lên, Phóng to, Trượt từ trái, Trượt từ phải và ba hiệu ứng 3D: Lật lên, Đung đưa, Chiều sâu.',
        'Khối Ảnh có thêm «Hiệu ứng 3D»: nghiêng theo chuột, lơ lửng, xoay khi cuộn.',
        '«Ẩn trên»: ẩn khối trên điện thoại hoặc trên máy tính.',
        'Tiêu đề khối: «Cỡ tiêu đề», «Căn tiêu đề», «Kiểu chữ tiêu đề» (in hoa), «Trang trí tiêu đề» (gạch, gạch đôi, ngôi sao).',
        'Khối có nút: nhóm «Kiểu nút» (đặc, viền, chỉ chữ; cỡ; bo góc; màu riêng). Banner chính có thêm nút thứ hai, căn chữ, vị trí, độ rộng nội dung, độ tối ảnh nền, màu chữ.',
        'Lưới sản phẩm: «Kiểu thẻ», «Tỉ lệ ảnh», «Hiện giá», nút trên thẻ và nút «Xem tất cả».',
      ],
      tips: ['Dùng hiệu ứng vừa phải: hai, ba khối có hiệu ứng là đủ nổi bật. Máy của khách bật chế độ giảm chuyển động thì hiệu ứng tự tắt.'],
    },
    en: {
      title: 'Block style and effects',
      steps: [
        'Select a block and scroll the right panel to «Style».',
        '«Space above», «Space below», «Background» (surface, accent, dark), «Text alignment», «Width» (narrow, full).',
        '«Entrance animation»: the block appears as shoppers scroll to it. Fade, Slide up, Zoom, Slide from left or right, and three 3D ones: Flip-up, Swing, Depth.',
        'The Image block also has «3D effect»: tilt toward the mouse, float, turn while scrolling.',
        '«Hide on»: hide the block on phones or on desktops.',
        'Block titles: «Title size», «Title alignment», «Title letters» (capitals), «Title decoration» (line, double line, star).',
        'Blocks with a button: «Button style» (filled, outline, text; size; corners; own colour). The Hero also has a second button, alignment, position, content width, image darkening, text colour.',
        'Product grid: «Card style», «Image shape», «Show price», a button on each card and a «View all» button.',
      ],
      tips: ['Use effects sparingly: two or three animated blocks stand out enough. They switch off for shoppers who ask for reduced motion.'],
    },
  },
  {
    id: 'look',
    img: 'look',
    vi: {
      title: 'Giao diện cả trang: màu, font, ảnh nền',
      steps: [
        'Mở cài đặt trang: bấm nút bảng màu «Giao diện trang» trên thanh công cụ, vùng trống ngoài các khối, hoặc chữ «Trang» phía trên bảng phải.',
        '«Phong cách»: 10 phong cách (Hiện đại, Tối giản, Sang trọng, Mộc mạc, Vui nhộn, Cổ điển, Thô mộc/brutal, Tạp chí, Tự nhiên, Nổi bật) đổi font, bo góc, nút, thẻ và tiêu đề của cả trang.',
        '«Bảng màu»: bộ màu dựng sẵn. «Phông chữ»: Không chân, Có chân, Trang trí.',
        'Đúng màu thương hiệu: chọn «Màu thương hiệu (nút, điểm nhấn)», «Màu nền», «Màu chữ». Để trống thì theo bảng màu.',
        '«Font tiêu đề», «Font nội dung»: 13 font Google có tiếng Việt. «Bo góc» và «Kiểu nút» (vuông, bo, viên thuốc).',
        '«Ảnh nền (cả trang)»: tải ảnh lên. «Độ mờ phủ ảnh nền» Sáng, Vừa, Đậm: chọn Đậm nếu chữ khó đọc. Khối không có nền riêng sẽ để lộ ảnh.',
        '«Hiệu ứng 3D»: Bật để thẻ và ảnh nghiêng theo chuột.',
      ],
      tips: [
        'Trên cửa hàng, header và footer kéo thả tự đổi theo màu, font và ảnh nền của trang đang xem.',
        'Màu chung cho cả cửa hàng (header, footer mặc định) ở tab «Giao diện».',
      ],
    },
    en: {
      title: 'Whole-page look: colours, fonts, background',
      steps: [
        'Open the page settings: the palette button «Page look» in the toolbar, an empty area outside the blocks, or «Page» above the right panel.',
        '«Design style»: 10 styles (modern, minimal, elegant, rustic, playful, classic, brutal, editorial, organic, bold) change fonts, corners, buttons, cards and headings of the whole page.',
        '«Color palette»: ready-made colour sets. «Font»: sans, serif, display.',
        'Exact brand colours: «Brand color (buttons, accents)», «Background color», «Text color». Empty means the palette decides.',
        '«Heading font», «Body font»: 13 Google fonts with Vietnamese. «Corners» and «Button shape» (square, rounded, pill).',
        '«Background image (whole page)»: upload one. «Background image veil» Light, Medium, Strong: pick Strong if text is hard to read. Blocks without their own background let it show.',
        '«3D effects»: On makes cards and images tilt toward the mouse.',
      ],
      tips: [
        'In the store, drag-and-drop headers and footers follow the colours, fonts and background of the page being viewed.',
        'Store-wide colours (default header and footer) are in the «Theme» tab.',
      ],
    },
  },
  {
    id: 'mobile',
    img: 'mobile',
    vi: {
      title: 'Hiển thị trên điện thoại',
      steps: [
        'Bấm nút điện thoại, máy tính bảng hoặc máy tính phía trên trang để xem thử từng cỡ màn hình.',
        'Trong «Kiểu»: «Điện thoại: căn chữ», «Điện thoại: khoảng cách trên/dưới», «Điện thoại: cỡ chữ».',
        '«Bố cục cột» và «Nhiều cột»: «Điện thoại: số cột» (1 hoặc 2). «Điện thoại: thứ tự» → «Cột cuối lên đầu» để ảnh nằm trên chữ.',
        '«Ẩn trên» điện thoại cho khối chỉ hợp với màn hình lớn.',
      ],
      tips: ['Phần lớn khách xem bằng điện thoại: luôn xem thử trước khi xuất bản.'],
    },
    en: {
      title: 'On phones',
      steps: [
        'The phone, tablet and desktop buttons above the page preview each screen size.',
        'In «Style»: «Phone: text alignment», «Phone: space above/below», «Phone: text size».',
        '«Columns layout» and «Multicolumn»: «Phone: columns» (1 or 2). «Phone: order» → «Last column first» puts the image above the text.',
        '«Hide on» phones for blocks that only suit big screens.',
      ],
      tips: ['Most shoppers browse on phones: always check before publishing.'],
    },
  },
  {
    id: 'ai',
    img: 'ai',
    vi: {
      title: 'Nhờ AI làm trang',
      intro: 'Có ba cách dùng AI, từ cả trang đến từng khối.',
      steps: [
        'Cả trang chủ: tab «Trang» → ô «Tạo trang chủ bằng AI». Mô tả cửa hàng rồi bấm «Tạo». Có thể chọn phong cách, để trống thì AI chọn theo ngành. Khoảng nửa phút sau, bấm «Dùng làm trang chủ» (kết quả vào bản nháp trang chủ, trang đang hiển thị giữ nguyên đến khi bạn xuất bản) hoặc «Tạo trang mới» (đặt tên, thành một trang riêng, trang chủ không đổi).',
        'Một khối: không chọn khối nào, ở đầu bảng phải chọn loại khối (Banner, Đoạn văn, FAQ, Cảm nhận khách hàng, Danh sách biểu tượng, Con số, Đếm ngược…), mô tả nội dung, bấm «Tạo bằng AI». Khối mới thêm vào cuối trang.',
        'Viết lại một khối: chọn Banner chính, Thanh thông báo, Đoạn văn, Thẻ hoặc Ảnh kèm chữ, bấm «Viết lại bằng AI». Không ưng thì Ctrl+Z.',
        'Trợ lý AI: tab «Trợ lý AI» bên trái, gõ yêu cầu như «thêm câu hỏi về giao hàng, màu ấm hơn». AI sửa ngay trên trang, bấm «Hoàn tác» nếu không ưng.',
      ],
      tips: [
        'Mô tả càng cụ thể càng tốt: ngành hàng, giọng văn, khuyến mãi (ghi rõ con số), danh mục muốn hiện, địa chỉ, link video.',
        'AI chỉ dùng danh mục và ảnh có sẵn của bạn, không tự bịa link ảnh.',
      ],
    },
    en: {
      title: 'Let AI build it',
      intro: 'Three ways to use AI, from a whole page to one block.',
      steps: [
        'Whole home page: «Pages» tab → «Generate your home page with AI». Describe the store and click «Generate». You can pick a style; empty lets the AI choose for your trade. About half a minute later click «Use as home page» (into the home page draft; the live page stays until you publish) or «Use as new page» (name it; a separate page, the home page is untouched).',
        'One block: with nothing selected, pick a block type at the top of the right panel (Hero, Rich text, FAQ, Testimonials, Icon list, Numbers, Countdown…), describe it, click «Create with AI». It is added at the end.',
        'Rewrite a block: select a Hero, Announcement banner, Rich text, Card or Image with text and click «Rewrite with AI». Ctrl+Z undoes it.',
        'AI assistant: the «AI assistant» tab on the left; type e.g. «add an FAQ about delivery, warmer colours». It edits the page right away; «Undo» reverts.',
      ],
      tips: [
        'Be specific: what you sell, tone, promotions (with numbers), collections to show, address, video link.',
        'The AI only uses your own collections and images; it never invents image links.',
      ],
    },
  },
  {
    id: 'library',
    img: 'library',
    vi: {
      title: 'Thư viện: mẫu dựng sẵn và khối đã lưu',
      steps: [
        'Tab «Thư viện» bên trái. «Mẫu dựng sẵn» là nhóm khối thiết kế sẵn (trang bán hàng, flash sale, câu chuyện thương hiệu…). Bấm để chèn sau khối đang chọn, hoặc cuối trang.',
        'Lưu một khối đã chỉnh: chọn khối, đặt tên ở mục «Khối đã lưu», bấm «Lưu». Ở trang khác, bấm tên khối để chèn một bản sao.',
        'Nút ⇄ «Chèn bản đồng bộ»: sửa khối đã lưu thì mọi trang dùng nó đổi theo, hợp cho dải khuyến mãi dùng chung.',
        'Nút ⟳ «Cập nhật từ khối đang chọn» thay bản gốc. Nút ✕ xoá khối đã lưu.',
      ],
    },
    en: {
      title: 'Library: patterns and saved blocks',
      steps: [
        '«Library» on the left. «Patterns» are ready-made groups of blocks (landing page, flash sale, brand story…). Click one to insert it after the selected block, or at the end.',
        'Save a block you styled: select it, name it under «Saved blocks», click «Save». On another page, click its name to insert a copy.',
        '⇄ «Insert synced»: edits to the saved block show on every page that uses it, handy for a shared promo strip.',
        '⟳ «Update from the selected block» replaces the original. ✕ deletes it.',
      ],
    },
  },
  {
    id: 'layouts',
    vi: {
      title: 'Header, footer, trang sản phẩm và trang danh mục',
      steps: [
        'Mặc định header và footer lấy từ tab «Giao diện»: logo, menu, thanh thông báo, màu.',
        'Tự thiết kế: tab «Trang» → «Tùy chỉnh đầu trang (kéo thả)» hoặc «Tùy chỉnh chân trang (kéo thả)». Sửa như trang thường; xuất bản là áp dụng cho mọi trang.',
        'Trang sản phẩm: «Tùy chỉnh trang sản phẩm» tạo một mẫu dùng cho mọi sản phẩm. Khối «Thông tin sản phẩm» là ảnh, giá, nút mua của sản phẩm khách đang xem; thêm khối khác xung quanh như câu hỏi thường gặp, lời khen.',
        'Trang danh mục: «Tùy chỉnh trang danh mục», khối «Sản phẩm của danh mục» hiện lưới và bộ lọc của danh mục đang xem.',
      ],
      tips: ['Chưa xuất bản thì cửa hàng vẫn dùng giao diện mặc định, nên cứ sửa thoải mái.'],
    },
    en: {
      title: 'Header, footer, product and collection pages',
      steps: [
        'By default the header and footer come from the «Theme» tab: logo, menu, announcement bar, colours.',
        'Design your own: «Pages» → «Customize header» or «Customize footer». Edit like any page; publishing applies it everywhere.',
        'Product page: «Customize product page» creates one template for every product. «Product information» holds the photos, price and buy button of the product being viewed; add other blocks around it (FAQ, quotes…).',
        'Collection page: «Customize collection page»; «Collection products» shows the grid and filters of the collection being viewed.',
      ],
      tips: ['Until published, the store keeps the default look, so experiment freely.'],
    },
  },
  {
    id: 'publish',
    img: 'publish',
    vi: {
      title: 'Lưu, xuất bản và lịch sử',
      steps: [
        'Bản nháp tự lưu 2 giây sau lần sửa cuối, nhãn trên thanh công cụ báo «Đã lưu». Ctrl+S hoặc nút đĩa mềm (Lưu bản nháp) để lưu ngay.',
        '«Xuất bản»: khách thấy thay đổi. Nhãn «Đang hiển thị vN» cho biết phiên bản đang chạy.',
        '«Lịch sử (n)»: chọn một phiên bản cũ để đưa nó về bản nháp, xuất bản lại nếu muốn quay về.',
        'Nút mũi tên ra ngoài (Xem như khách hàng) mở cửa hàng ở tab mới, đúng bản đã xuất bản.',
      ],
      tips: ['Rời trang khi còn thay đổi chưa lưu, trình duyệt sẽ hỏi lại.'],
    },
    en: {
      title: 'Save, publish and history',
      steps: [
        'Drafts save 2 seconds after your last edit; the toolbar says «Saved». Ctrl+S or the floppy-disk button (Save draft) saves now.',
        '«Publish» makes it live. «Live vN» shows which version is running.',
        '«History (n)»: pick an older version to load it into the draft, publish it to roll back.',
        'The arrow-out button (View as customer) opens the store in a new tab with the published version.',
      ],
      tips: ['Leaving with unsaved changes, the browser asks first.'],
    },
  },
  {
    id: 'seo',
    img: 'seo',
    vi: {
      title: 'SEO và chia sẻ',
      steps: [
        'Mở cài đặt trang, kéo xuống cuối.',
        '«Tiêu đề SEO» (khoảng 60 ký tự) và «Mô tả SEO» (khoảng 160 ký tự): dòng chữ hiện trên Google.',
        '«Ảnh khi chia sẻ»: ảnh hiện khi gửi link trang.',
        'Ô xem trước bên dưới cho thấy trang sẽ hiện thế nào trên Google và Facebook.',
        'Tab «Chấm điểm» bên trái: điểm trang trên 100 và những gì còn thiếu, có nút «Sửa giúp tôi». Mở «Vì sao?» để xem lý do và nguồn (Google, Lighthouse, Nielsen Norman Group); «Điểm được tính thế nào?» liệt kê mọi quy tắc và số điểm.',
      ],
      tips: ['Để trống thì dùng tên trang và banner đầu tiên.'],
    },
    en: {
      title: 'SEO and sharing',
      steps: [
        'Open the page settings and scroll to the end.',
        '«SEO title» (about 60 characters) and «SEO description» (about 160): what Google shows.',
        '«Share image»: the picture shown when the link is shared.',
        'The preview below shows the page on Google and Facebook.',
        '«Score» tab on the left: the page score out of 100 and what is missing, with «Fix it for me». «Why?» gives the reason and its source (Google, Lighthouse, Nielsen Norman Group); «How is the score worked out?» lists every rule and its points.',
      ],
      tips: ['Left empty, the page title and first banner are used.'],
    },
  },
  {
    id: 'faq',
    vi: {
      title: 'Phím tắt và câu hỏi thường gặp',
      steps: [
        'Ctrl+S: lưu ngay. Ctrl+Z: hoàn tác. Ctrl+Shift+Z: làm lại. Esc: thoát hướng dẫn từng bước.',
        'Sửa rồi mà khách không thấy? Bạn chưa bấm «Xuất bản».',
        'Lỡ xoá khối? Ctrl+Z, hoặc lấy lại phiên bản cũ ở «Lịch sử».',
        'Header không đổi màu theo trang? Chỉ header, footer làm bằng kéo thả mới đổi theo; header mặc định dùng màu ở tab «Giao diện».',
        'Ảnh nên rộng từ 1600px cho banner. Hệ thống tự nén và gửi cỡ vừa với màn hình của khách.',
      ],
    },
    en: {
      title: 'Shortcuts and FAQ',
      steps: [
        'Ctrl+S: save now. Ctrl+Z: undo. Ctrl+Shift+Z: redo. Esc: leave the tour.',
        'Edited but shoppers don\'t see it? You haven\'t clicked «Publish».',
        'Deleted a block by mistake? Ctrl+Z, or restore an older version from «History».',
        'Header doesn\'t follow the page colours? Only drag-and-drop headers and footers do; the default one uses the «Theme» colours.',
        'Banner images look best 1600px wide or more. They are compressed and resized for each screen automatically.',
      ],
    },
  },
]

export function HelpPage() {
  const vi = lang === 'vi'
  // hash routing (#/help) owns the URL fragment, so the contents scroll instead of linking to #ids
  const go = (id: string) => document.getElementById(`help-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <div className="help-page">
      <nav className="panel help-toc" aria-label={vi ? 'Mục lục' : 'Contents'}>
        <strong>{vi ? 'Mục lục' : 'Contents'}</strong>
        <ol>
          {CHAPTERS.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => go(c.id)}>
                {c[lang].title}
              </button>
            </li>
          ))}
        </ol>
        <a className="btn secondary" href="#/pages">
          {vi ? 'Mở trình sửa' : 'Open the editor'}
        </a>
      </nav>
      <div className="help-body">
        <h1>{vi ? 'Hướng dẫn Page Builder' : 'Page Builder manual'}</h1>
        {CHAPTERS.map((c, n) => {
          const x = c[lang]
          return (
            <section key={c.id} id={`help-${c.id}`} className="panel help-chapter">
              <h2>
                {n + 1}. {x.title}
              </h2>
              {x.intro ? <p>{x.intro}</p> : null}
              <ol>
                {x.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              {x.tips?.map((tip) => (
                <p key={tip} className="help-tip">
                  💡 {tip}
                </p>
              ))}
              {c.img ? (
                // width/height reserve the space, so lazy images don't push chapters while the contents scroll
                <img src={`/help/${c.img}.jpg`} alt={x.title} loading="lazy" width={1440} height={c.img === 'publish' ? 378 : 900} />
              ) : null}
            </section>
          )
        })}
      </div>
    </div>
  )
}

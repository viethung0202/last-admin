// Orders, Draft orders, Discounts
export const orders: Record<string, string> = {
  // order / payment statuses (display only)
  PENDING: 'Chờ thanh toán',
  SUCCEEDED: 'Thành công',
  FAILED: 'Thất bại',

  // shared
  Status: 'Trạng thái',
  All: 'Tất cả',
  'Loading...': 'Đang tải...',
  Add: 'Thêm',
  Edit: 'Sửa',
  Delete: 'Xóa',
  Cancel: 'Hủy',
  Active: 'Đang bán',
  Draft: 'Bản nháp',

  // OrdersPage
  Hide: 'Ẩn',

  // DraftOrdersPage
  Quantity: 'Số lượng',
  Remove: 'Gỡ',
  'Save draft': 'Lưu đơn nháp',

  // DiscountsPage
  Type: 'Loại',
}

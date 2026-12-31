# Đặc tả kết ca và thông báo theo vai trò — áp dụng cho io-manager

Tài liệu bàn giao từ Inside Out Manager, tham chiếu commit `105e87d`. Có thể đưa nguyên file này cho người hoặc agent triển khai trong project `io-manager`.

Mục tiêu chính: **chỉ admin nhận thông báo kết ca có số liệu; nhân viên nhận lời cảm ơn dễ thương, có tên người vừa kết ca, không kèm thông tin đối soát**. Thông báo phải được gửi từ sự kiện đã lưu thành công và có cơ chế chống trùng, thử lại.

Tên bảng, role, route và SQL bên dưới là tham chiếu từ Inside Out Manager. Chưa kiểm tra cấu trúc của `io-manager`; cần đối chiếu với code thật của project đích trước khi áp dụng. Không sao chép thông tin kết nối, khóa, project ID hoặc tài khoản từ project nguồn.

## 1. Hành vi cần đạt

| Người nhận | Nội dung | Đích khi bấm thông báo |
| --- | --- | --- |
| Admin đang hoạt động, cùng cửa hàng | Tên nhân viên, số đơn, doanh thu, tiền mặt dự kiến, tiền thực đếm, chênh lệch, ghi chú đối soát rút gọn | Màn quản lý/chấm công để xem ca; nguồn dùng `/admin/attendance` |
| Nhân viên đang hoạt động, cùng cửa hàng | Tên người vừa kết ca và lời cảm ơn, nhắc về nhà cẩn thận | Màn ca của nhân viên; nguồn dùng `/shift` |
| Người vừa tự kết ca | Nhận lời chào nhân viên ngay trên thiết bị đang thao tác, sau khi lưu thành công | Màn ca của nhân viên |
| Cộng tác viên, hồ sơ không hoạt động, role lạ hoặc không xác định | Không nhận thông báo kết ca nhân viên | Không áp dụng |

Để tránh trùng, push từ máy chủ bỏ qua các subscription thuộc tài khoản người vừa kết ca. Người này đã được báo cục bộ trên thiết bị thao tác; các thiết bị khác của cùng tài khoản cũng bị bỏ qua trong lần gửi remote đó.

Nếu `io-manager` có hệ thống vai trò khác, cần map quyền tương đương. Không mặc định role lạ thành nhân viên hoặc admin.

## 2. Nội dung thông báo

### Dành cho nhân viên

Tiêu đề:

```text
{Tên nhân viên} đã kết ca 🌷
```

Nội dung:

```text
Cảm ơn {Tên nhân viên} vì một ngày làm việc chăm chỉ nha! Về nhà cẩn thận, ăn ngon và nghỉ ngơi thật ấm áp nhé 💛
```

Tên được lấy từ hồ sơ phía máy chủ. Nếu tên trống sau khi trim, dùng `Nhân viên`.

Payload dành cho nhân viên không chứa doanh thu, số đơn, số tiền, chênh lệch hay ghi chú đối soát — kể cả trong các trường `data`, `url` hoặc trường phụ khác. Phải tạo một payload mới, không chỉ sửa `body` của payload admin.

### Dành cho admin

Ví dụ minh họa, không phải dữ liệu cửa hàng:

```text
Linh đã kết ca

3 đơn · Doanh thu: 1.500.000 ₫
Tiền mặt dự kiến: 550.000 ₫
Thực đếm: 540.000 ₫
Chênh lệch: -10.000 ₫
Ghi chú: Kiểm đếm thiếu, cần đối soát lại.
```

Chênh lệch = thực đếm − tiền mặt dự kiến. Số âm là thiếu, số dương là thừa. Chỉ lấy tối đa 200 ký tự Unicode của ghi chú và thêm `…` nếu còn dài; ghi chú đầy đủ vẫn nằm trong màn chi tiết. Giữ payload dưới giới hạn của dịch vụ push.

## 3. Luồng kết ca

Trạng thái tham chiếu:

```text
open → submitted → approved
```

1. Nhân viên mở màn ca đang làm của mình và chọn kết ca.
2. Giao diện hiển thị tiền mặt dự kiến, ô nhập thực đếm và ghi chú đối soát.
3. Chặn thao tác khi đang gửi hoặc còn đơn chờ đồng bộ cần xử lý. Thông báo rõ lý do.
4. Backend xác thực người dùng, cửa hàng, quyền với ca và trạng thái `open`.
5. Khóa bản ghi ca khi ghi nhận kết ca để tránh hai yêu cầu cùng xử lý.
6. Backend tự tính tiền mặt dự kiến từ dữ liệu đã lưu; không tin tổng tiền do client gửi.
7. Kiểm tra thực đếm hợp lệ, không âm. Nếu có chênh lệch thì bắt buộc ghi chú.
8. Lưu `expected_cash`, `actual_cash`, `note`, `ended_at` và chuyển sang `submitted`.
9. Tạo một sự kiện thông báo trong cùng transaction với thay đổi trạng thái.
10. Sau khi lưu thành công, thiết bị thao tác hiện lời chào cục bộ; máy chủ xử lý push cho những người nhận còn lại.
11. Admin xem/duyệt ca. Việc duyệt không tạo lại thông báo kết ca.

Trong project nguồn, nhân viên tự kết ca; admin quản lý và duyệt, cộng tác viên không dùng ca nhân viên. Khi chuyển sang `io-manager`, giữ chính sách nghiệp vụ hiện có nếu project đích có quy trình khác đã được xác định.

### Công thức tài chính

```text
Tiền mặt dự kiến = tiền đầu ca + tổng giao dịch tiền mặt của ca
Chênh lệch       = tiền thực đếm − tiền mặt dự kiến
Doanh thu ca     = tổng total của các đơn completed thuộc ca
Số đơn          = số đơn completed thuộc ca
```

Tổng giao dịch tiền mặt cần tính cả các bút toán đảo/hoàn tiền tương ứng. Không cộng thanh toán chuyển khoản hoặc thẻ vào quỹ tiền mặt. Nếu project đích dùng một sổ quỹ khác, dùng sổ quỹ đó làm nguồn chuẩn; không thay đổi cách đối soát hiện có một cách ngầm định.

Không tính doanh thu từ đơn đã hủy. Tổng hợp trong database hoặc dùng truy vấn tổng hợp chính thức để tránh giới hạn 1.000 dòng của API. Các số tiền VND dùng số nguyên.

## 4. Kiến trúc thông báo

```mermaid
flowchart TD
  A[Nhân viên gửi yêu cầu kết ca] --> B[Backend kiểm tra và khóa ca]
  B --> C[Lưu ca và tạo delivery job cùng transaction]
  C --> D[Commit thành công]
  D --> E[Lời chào cục bộ cho người thao tác]
  D --> F[Worker nhận job và đọc lại ca đã commit]
  F --> G[Tra hồ sơ và role đang hoạt động trong cùng cửa hàng]
  G --> H[Admin: payload đối soát]
  G --> I[Nhân viên: payload lời cảm ơn]
  G --> J[Role khác: bỏ qua]
  H --> K[Gửi và lưu kết quả từng thiết bị]
  I --> K
```

Điểm quan trọng:

- Không gửi push chỉ dựa vào callback frontend; đóng app không được làm mất sự kiện.
- Không gửi trước khi transaction kết ca commit.
- Không tin role, tên nhân viên hoặc số liệu tài chính trong request/webhook. Đọc lại từ database.
- Webhook phải được xác thực bằng cơ chế hiện có của project.
- Chỉ chọn subscription của đúng cửa hàng và hồ sơ đang hoạt động.
- Bỏ qua subscription của người vừa thực hiện thao tác để không báo trùng với local notification.
- Không thay đổi luồng thông báo đơn hàng, chi phí hoặc các role khác ngoài phạm vi này.

## 5. Hợp đồng dữ liệu riêng cho dịch vụ gửi

Backend gửi push cần lấy được dữ liệu sau từ ca đã lưu:

```ts
type ShiftCloseDetails = {
  employee_name: string;
  total_sales: number;
  order_count: number;
  expected_cash: number;
  actual_cash: number;
  note: string;
};
```

Đây là dữ liệu riêng cho dịch vụ gửi, không phải response để mọi nhân viên gọi trực tiếp. Việc hạn chế payload thông báo không tự thay đổi chính sách xem doanh số/lương của nhân viên trong các màn khác.

Nếu dùng Supabase, chỉ `service_role` được gọi RPC lấy toàn bộ dữ liệu thông báo này. Không đưa service key vào browser. Nếu dùng backend khác, đặt truy vấn tổng hợp trong lớp backend tương đương và kiểm soát tenant/cửa hàng.

## 6. Mẫu TypeScript tách payload

Mẫu độc lập dưới đây dành riêng cho sự kiện kết ca. Đặt hàm tạo lời chào ở một module thuần, không phụ thuộc Deno hoặc secret, để client và backend dùng cùng nội dung.

```ts
type PushMessage = {
  title: string;
  options: {
    body: string;
    icon: string;
    badge: string;
    data: { url: string };
  };
};

type ShiftCloseDetails = {
  employee_name: string;
  total_sales: number;
  order_count: number;
  expected_cash: number;
  actual_cash: number;
  note: string;
};

export function staffShiftClosedMessage(employeeName: string): PushMessage {
  const name = employeeName.trim() || "Nhân viên";
  return {
    title: `${name} đã kết ca 🌷`,
    options: {
      body: `Cảm ơn ${name} vì một ngày làm việc chăm chỉ nha! Về nhà cẩn thận, ăn ngon và nghỉ ngơi thật ấm áp nhé 💛`,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: "/shift" },
    },
  };
}

export function remoteShiftClosedMessage(input: {
  recipientId: string;
  recipientRole?: string;
  actorId: string;
  employeeName: string;
  details?: ShiftCloseDetails;
}): PushMessage | null {
  if (!input.recipientRole || input.recipientId === input.actorId) return null;

  if (input.recipientRole === "staff") {
    // Payload mới, không kế thừa bất kỳ trường riêng tư nào của admin.
    return staffShiftClosedMessage(input.employeeName);
  }

  if (input.recipientRole !== "admin" || !input.details) return null;

  const d = input.details;
  const money = (value: number) => new Intl.NumberFormat("vi-VN", {
    style: "currency", currency: "VND", maximumFractionDigits: 0,
  }).format(value);
  const note = Array.from(d.note.trim());

  return {
    title: `${d.employee_name} đã kết ca`,
    options: {
      body: [
        `${d.order_count} đơn · Doanh thu: ${money(d.total_sales)}`,
        `Tiền mặt dự kiến: ${money(d.expected_cash)}`,
        `Thực đếm: ${money(d.actual_cash)}`,
        `Chênh lệch: ${money(d.actual_cash - d.expected_cash)}`,
        ...(note.length
          ? [`Ghi chú: ${note.slice(0, 200).join("")}${note.length > 200 ? "…" : ""}`]
          : []),
      ].join("\n"),
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: "/admin/attendance" },
    },
  };
}
```

Các route và đường dẫn icon trong ví dụ phải đổi theo `io-manager`.

Local notification gọi `staffShiftClosedMessage(employeeName)` sau khi kết ca thành công, không gọi hàm phân phối remote vì hàm remote chủ động bỏ qua actor. Không truyền doanh thu vào hàm tạo thông báo cục bộ.

## 7. Migration Supabase tham chiếu

**Điều kiện trước khi dùng:** project đích đã có các bảng `shifts`, `members`, `orders`, `push_notification_jobs` và hệ thống outbox với hàm `enqueue_push_notification()` nhận được các bảng nguồn. Đối chiếu tên constraint, role, cột và schema thực tế trước khi chạy.

Nếu chưa có outbox, làm phần 8 trước. Không chạy đoạn SQL này trên một schema thiếu các thành phần nền.

```sql
alter table public.push_notification_jobs
  drop constraint push_notification_jobs_source_table_check;

alter table public.push_notification_jobs
  add constraint push_notification_jobs_source_table_check
  check (source_table in ('orders', 'expenses', 'shifts'));

create function public.shift_close_notification_details(p_shop uuid, p_shift uuid)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'employee_name', coalesce(m.name, 'Nhân viên'),
    'total_sales', coalesce((
      select sum(o.total)
      from public.orders o
      where o.shop_id = s.shop_id
        and o.shift_id = s.id
        and o.status = 'completed'
    ), 0),
    'order_count', (
      select count(*)
      from public.orders o
      where o.shop_id = s.shop_id
        and o.shift_id = s.id
        and o.status = 'completed'
    ),
    'expected_cash', coalesce(s.expected_cash, 0),
    'actual_cash', coalesce(s.actual_cash, 0),
    'note', coalesce(s.note, '')
  )
  from public.shifts s
  left join public.members m
    on m.shop_id = s.shop_id and m.id = s.user_id
  where s.shop_id = p_shop
    and s.id = p_shift
    and s.status in ('submitted', 'approved');
$$;

revoke all on function public.shift_close_notification_details(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.shift_close_notification_details(uuid, uuid)
  to service_role;

create trigger notify_push_shift_closed
after update of status on public.shifts
for each row
when (old.status = 'open' and new.status = 'submitted')
execute function public.enqueue_push_notification();
```

RPC trên dùng `security invoker`; tài khoản dịch vụ cần quyền đọc các bảng liên quan theo cấu hình Supabase của project. Không mở quyền RPC cho toàn bộ `authenticated` để chữa lỗi quyền của dịch vụ.

Worker phải chấp nhận nguồn `shifts`, chỉ xử lý ca `submitted` hoặc `approved`, đọc lại ca đã commit và gọi RPC bằng tài khoản dịch vụ. `approved` vẫn hợp lệ vì admin có thể duyệt trước khi job được xử lý. Payload cho staff luôn được tạo riêng theo phần 6.

## 8. Nếu io-manager chưa có durable outbox

Tận dụng hạ tầng notification hiện có nếu đáp ứng được các yêu cầu sau; không bắt buộc chuyển stack sang Supabase.

- Job lưu bền trong database, được tạo cùng transaction kết ca.
- Có ID sự kiện, tenant/cửa hàng, loại sự kiện hoặc bảng nguồn, ID ca, trạng thái, số lần thử, thời điểm thử tiếp theo, lỗi cuối và các thiết bị đã gửi thành công.
- Có khóa duy nhất cho sự kiện kết ca của một ca. Nguồn dùng `(source_table, record_id)`; có thể dùng `(shop_id, event_type, shift_id)` nếu phù hợp kiến trúc đích.
- Worker claim job nguyên tử, tránh hai tiến trình cùng xử lý. Có lease/timeout để phục hồi khi worker chết.
- Lưu kết quả sau từng thiết bị gửi thành công. Retry chỉ gửi cho các thiết bị chưa thành công.
- Lỗi tạm thời được thử lại theo chính sách giới hạn của hệ thống. Subscription hết hạn được gỡ đúng thiết bị.
- Dùng notification tag ổn định theo job để giảm thông báo trùng nếu một lần gửi thành công nhưng bước lưu kết quả bị gián đoạn.
- Việc sửa giờ công, sửa ghi chú hoặc duyệt ca không tạo lại sự kiện kết ca.
- Không gửi lại thông báo cho toàn bộ lịch sử ca khi chạy migration.

Trong nguồn, những thành phần nền nằm tại:

| Thành phần | File tham chiếu |
| --- | --- |
| Bảng job, enqueue, claim, retry | `supabase/migrations/202612130001_push_delivery_jobs.sql` |
| Xác thực webhook khi dispatch | `supabase/migrations/202612130003_push_webhook_auth.sql` |
| Worker xử lý push, đọc role và dữ liệu đã commit | `supabase/functions/notify_push/index.ts` |
| Gửi từng thiết bị và ghi nhận kết quả | `supabase/functions/notify_push/delivery.ts` |
| Tạo nội dung theo người nhận | `supabase/functions/notify_push/recipient.ts` |

## 9. Kiểm thử chấp nhận

1. Kết ca hợp lệ lưu đúng số liệu, giờ kết thúc và trạng thái chờ duyệt.
2. Thực đếm âm hoặc có chênh lệch mà thiếu ghi chú bị từ chối; không tạo job.
3. Không kết ca hộ ca khác hoặc ca ở cửa hàng khác khi không có quyền tương ứng.
4. Một lần kết ca thành công tạo đúng một job; bấm/gửi lại không tạo job thứ hai.
5. Duyệt ca và sửa thông tin ca đã kết không phát lại thông báo kết ca.
6. Admin nhận đúng số liệu, đơn bị hủy không được cộng vào doanh thu/số đơn.
7. Staff nhận đúng tên và lời chào. Kiểm tra toàn bộ JSON payload không chứa tiền, số đơn hoặc ghi chú riêng tư.
8. Collaborator, hồ sơ không hoạt động và role không xác định bị loại.
9. Actor nhận thông báo local; remote bỏ qua các subscription của actor.
10. Client thường, kể cả admin đăng nhập bằng JWT thông thường, không gọi được RPC dành riêng cho dịch vụ gửi.
11. RPC trả dữ liệu đúng cửa hàng và không trả chi tiết khi cặp cửa hàng/ca không khớp.
12. Webhook không có xác thực hợp lệ bị từ chối trước khi xử lý job.
13. Push lỗi tạm thời được thử lại; thiết bị đã nhận thành công không bị gửi lại trong retry thông thường.
14. Nội dung admin có ghi chú rất dài vẫn nằm trong giới hạn payload.
15. Kiểm tra thực tế trên điện thoại đã đăng ký push: khi app đang mở, chạy nền và đã đóng.

Kiểm thử database bằng transaction rollback không được gửi thông báo thử tới nhân viên thật. Kiểm thử payload/transport dùng subscription giả hoặc môi trường thử riêng. Kiểm tra hiển thị trên hệ điều hành là một bước riêng, không suy ra từ unit test.

## 10. Thứ tự triển khai

1. Đọc schema, cơ chế phân quyền và notification hiện có của `io-manager`; map tên bảng, role, trạng thái và route.
2. Thêm hàm tạo payload public/private, kiểm thử phân quyền và giữ nguyên các loại thông báo khác.
3. Triển khai worker/backend hỗ trợ sự kiện kết ca trước khi bật trigger tạo sự kiện đó.
4. Áp dụng migration và quyền RPC; xác nhận job được tạo đúng, kiểm tra bằng rollback nếu thử trên production.
5. Triển khai frontend: bỏ mẫu thông báo cũ có doanh thu dành cho người kết ca; dùng lời chào public sau khi lưu thành công.
6. Kiểm tra production của project đích theo quy trình deploy hiện có. Với Cloudflare, xác nhận đúng nhánh `main`, Worker và môi trường của `io-manager`.
7. Mở lại/cập nhật PWA trên thiết bị dùng thực tế để tải mã mới, rồi kiểm tra một ca kết thúc thật khi được phép.

## 11. Nguồn đã triển khai tại Inside Out Manager

| Hạng mục | File |
| --- | --- |
| Sự kiện kết ca và RPC riêng | `supabase/migrations/20261221021602_shift_close_notifications.sql` |
| Nội dung admin/staff và lọc role | `supabase/functions/notify_push/recipient.ts` |
| Luồng push phía máy chủ | `supabase/functions/notify_push/index.ts` |
| Thông báo local | `src/lib/notifications.ts` |
| Gọi thông báo sau khi kết ca | `src/components/manager.tsx` |
| Kiểm thử payload theo role | `tests/push-recipients.test.ts` |
| Kiểm thử thông báo local | `tests/shift-notifications.test.ts` |
| Kiểm thử transaction, job và quyền RPC | `tests/database.test.ts` |

Bản nguồn đã qua 68 kiểm thử toàn repo, lint, TypeScript, build production và kiểm tra database/API trên môi trường đã triển khai. Con số 68 là của project nguồn, không phải số test bắt buộc cho `io-manager`. Việc hiển thị push trên điện thoại thật chưa được xác nhận bằng các kiểm tra tự động đó.

## 12. Phạm vi khi áp dụng

Triển khai luồng kết ca và phân quyền thông báo mô tả trong tài liệu. Giữ các quy tắc tính lương, doanh thu, tồn kho, quản lý ca và thông báo khác của `io-manager`, trừ khi cần sửa một điểm cụ thể để đáp ứng đặc tả và có kiểm thử tương ứng. Không triển khai trực tiếp các migration nguồn trước khi kiểm tra tính tương thích với schema đích.

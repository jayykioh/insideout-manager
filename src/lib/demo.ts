import type { Snapshot, Command, Order } from "./types";
import {
  checkoutSchema,
  expectedCash,
  productSchema,
  settingsSchema,
} from "./domain";
export const ADMIN = "00000000-0000-4000-8000-000000000001";
export const STAFF = "00000000-0000-4000-8000-000000000002";
export const COLLABORATOR = "00000000-0000-4000-8000-000000000004";
const uid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export function seed(): Snapshot {
  return {
    shop_id: uid(100),
    user: {
      id: ADMIN,
      name: "Minh Anh",
      role: "admin",
      active: true,
      hourly_rate: 35000,
      color: "#9cabbc",
    },
    members: [
      {
        id: ADMIN,
        name: "Minh Anh",
        role: "admin",
        active: true,
        hourly_rate: 35000,
        color: "#9cabbc",
      },
      {
        id: STAFF,
        name: "Hoàng Nam",
        role: "staff",
        active: true,
        hourly_rate: 25000,
        color: "#b4a18e",
      },
      {
        id: uid(3),
        name: "Thu Hà",
        role: "staff",
        active: true,
        hourly_rate: 25000,
        color: "#91a89a",
      },
      {
        id: COLLABORATOR,
        name: "Linh Ký Gửi",
        role: "collaborator",
        active: true,
        hourly_rate: 0,
        consignment_fee: 4000000,
        color: "#a88f7a",
      },
    ],
    products: [{id:uid(101),name:"Áo ký gửi",sku:"COLLAB-001",category:"Áo thun",variant:"Đen / M",price:650000,stock:5,active:true,color:"#676b63",kind:"tee",cost:0,sale_type:"collaborator",collaborator_id:COLLABORATOR}],
    orders: [],
    shifts: [],
    expenses: [],
    movements: [],
    audit: [],
    settings: {
      name: "Inside Out",
      address: "Vietnam · Everyday essentials",
      phone: "",
      receipt_footer: "Cảm ơn đã chọn Inside Out. Hẹn gặp lại!",
      allow_staff_cancel: false,
      theme: "dark",
      bonus_percent: 1,
    },
  };
}
export function reduceCommand(source: Snapshot, command: Command): Snapshot {
  const extra=operations(source,command);if(extra)return extra;
  const s = structuredClone(source);
  const p = command.payload;
  const admin = s.user.role === "admin";
  if (s.user.role === "collaborator" && command.type !== "consignment_request_fee") throw Error("Không có quyền thao tác.");
  const now = new Date().toISOString();
  const audit = (action: string, detail: string) =>
    s.audit.unshift({
      id: crypto.randomUUID(),
      action,
      detail,
      actor_id: s.user.id,
      created_at: now,
    });
  const needAdmin = () => {
    if (!admin) throw Error("Chỉ quản lý được thực hiện thao tác này.");
  };
  switch (command.type) {
    case "checkout": {
      const c = checkoutSchema.parse(p);
      const previous=s.orders.find((o)=>o.id===c.id);
      if(previous){
        if(previous.user_id!==s.user.id||previous.shift_id!==c.shift_id||previous.cash!==c.cash||previous.transfer!==c.transfer||previous.card!==c.card||previous.payment_method!==c.payment_method||previous.discount!==c.discount||previous.note!==c.note||previous.created_at!==c.occurred_at||JSON.stringify(previous.lines.map(({product_id,quantity,price})=>({product_id,quantity,price})))!==JSON.stringify(c.lines.map(({product_id,quantity,price})=>({product_id,quantity,price}))))throw Error("Mã đơn đã được dùng cho nội dung khác.");
        return s;
      }
      const shift = s.shifts.find(
        (x) =>
          x.id === c.shift_id && x.user_id === s.user.id && x.status === "open",
      );
      if (!admin && !shift) throw Error("Bắt đầu ca làm trước khi thanh toán.");
      const lines = c.lines.map((l) => {
        const product = s.products.find(
          (x) => x.id === l.product_id && x.active,
        );
        if (!product) throw Error("Sản phẩm không còn được bán.");
        if (l.price !== product.price)
          throw Error("Giá đã thay đổi. Vui lòng thêm lại sản phẩm.");
        if (!c.offline && product.stock < l.quantity)
          throw Error("Số lượng vượt tồn kho.");
        product.stock -= l.quantity;
        s.movements.unshift({
          id: crypto.randomUUID(),
          product_id: product.id,
          quantity: -l.quantity,
          reason: "Bán hàng",
          created_at: now,
        });
        return { ...l, name: product.name, variant: product.variant, collaborator_id: product.collaborator_id };
      });
      s.orders.unshift({
        id: c.id,
        number: `IO-${String(s.orders.length + 1).padStart(5, "0")}`,
        user_id: s.user.id,
        shift_id: c.shift_id,
        created_at: c.occurred_at,
        total: c.cash + c.transfer + c.card,
        cost_total:c.lines.reduce((n,l)=>n+(s.products.find(x=>x.id===l.product_id)?.cost||0)*l.quantity,0),
        cash: c.cash,
        transfer: c.transfer,
        card: c.card,
        payment_method: c.payment_method,
        discount: c.discount,
        note: c.note,
        status: "completed",
        lines,
      });
      audit("checkout", c.id);
      break;
    }
    case "cancel": {
      if (!admin && !s.settings.allow_staff_cancel)
        throw Error("Đơn này cần quản lý hủy.");
      const o = s.orders.find((x) => x.id === p.id);
      if (!o || (!admin && o.user_id !== s.user.id))
        throw Error("Không tìm thấy đơn.");
      if (o.status === "cancelled") return s;
      const reason = String(p.reason || "").trim();
      if (!reason) throw Error("Nhập lý do hủy đơn.");
      o.status = "cancelled";
      o.reason = reason;
      for (const l of o.lines) {
        const product = s.products.find((x) => x.id === l.product_id);
        if (product) product.stock += l.quantity;
        s.movements.unshift({
          id: crypto.randomUUID(),
          product_id: l.product_id,
          quantity: l.quantity,
          reason: `Hủy ${o.number}: ${reason}`,
          created_at: now,
        });
      }
      audit("cancel", o.number + ": " + reason);
      break;
    }
    case "open_shift": {
      if (admin) throw Error("Ca làm việc chỉ dành cho nhân viên.");
      if (s.shifts.some((x) => x.user_id === s.user.id && x.status === "open"))
        throw Error("Đã có ca đang mở.");
      const opening = Number(p.opening_cash);
      if (!Number.isSafeInteger(opening) || opening < 0)
        throw Error("Tiền đầu ca không hợp lệ.");
      s.shifts.unshift({
        id: crypto.randomUUID(),
        user_id: s.user.id,
        started_at: now,
        ended_at: null,
        opening_cash: opening,
        actual_cash: null,
        expected_cash: null,
        note: "",
        status: "open",
      });
      audit("check_in", "Bắt đầu ca");
      break;
    }
    case "close_shift": {
      if (admin) throw Error("Ca làm việc chỉ dành cho nhân viên.");
      const shift = s.shifts.find(
        (x) => x.id === p.id && x.user_id === s.user.id && x.status === "open",
      );
      if (!shift) throw Error("Không có ca đang mở.");
      const actual = Number(p.actual_cash);
      if (!Number.isSafeInteger(actual) || actual < 0)
        throw Error("Tiền thực tế không hợp lệ.");
      const expected = expectedCash(shift, s.orders);
      if (actual !== expected && !String(p.note || "").trim())
        throw Error("Ghi chú lý do chênh lệch.");
      Object.assign(shift, {
        actual_cash: actual,
        expected_cash: expected,
        note: String(p.note || ""),
        ended_at: now,
        status: "submitted",
      });
      audit("close_shift", shift.id);
      break;
    }
    case "approve_shift": {
      needAdmin();
      const shift = s.shifts.find(
        (x) => x.id === p.id && x.status === "submitted",
      );
      if (!shift) throw Error("Ca chưa được gửi duyệt.");
      shift.status = "approved";
      audit("approve_shift", shift.id);
      break;
    }
    case "product": {
      needAdmin();
      const product = productSchema.parse(p);
      if (product.collaborator_id && !s.members.some(m => m.id === product.collaborator_id && m.role === "collaborator" && m.active)) throw Error("Cộng tác viên không hợp lệ.");
      if (s.products.some((x) => x.sku === product.sku && x.id !== product.id))
        throw Error("SKU đã tồn tại.");
      const old = s.products.find((x) => x.id === product.id);
      if (old) Object.assign(old, { ...product, stock: old.stock });
      else s.products.unshift({ ...product, id: crypto.randomUUID() });
      audit("product", product.name);
      break;
    }
    case "stock": {
      needAdmin();
      const product = s.products.find((x) => x.id === p.id);
      const quantity = Number(p.quantity);
      if (
        !product ||
        !Number.isSafeInteger(quantity) ||
        !quantity ||
        !String(p.reason || "").trim()
      )
        throw Error("Nhập số lượng và lý do điều chỉnh.");
      product.stock += quantity;
      s.movements.unshift({
        id: crypto.randomUUID(),
        product_id: product.id,
        quantity,
        reason: String(p.reason),
        created_at: now,
      });
      audit("stock", product.sku);
      break;
    }
    case "expense": {
      needAdmin();
      const amount = Number(p.amount);
      if (
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        !String(p.note || "").trim()
      )
        throw Error("Nhập số tiền và nội dung chi phí.");
      s.expenses.unshift({
        id: crypto.randomUUID(),
        amount,
        category: String(p.category),
        note: String(p.note),
        created_at: now,
      });
      audit("expense", String(p.note));
      break;
    }
    case "member": {
      needAdmin();
      const name = String(p.name || "").trim();
      const rate = Number(p.hourly_rate);
      if (!name || !Number.isSafeInteger(rate) || rate < 0)
        throw Error("Thông tin nhân viên chưa hợp lệ.");
      const member = s.members.find((x) => x.id === p.id);
      if (
        member?.id === s.user.id &&
        (p.active === false || p.role !== "admin")
      )
        throw Error("Không thể tự khóa hoặc hạ quyền tài khoản quản lý.");
      if (member)
        Object.assign(member, {
          name,
          hourly_rate: rate,
          role: p.role === "admin" ? "admin" : p.role === "collaborator" ? "collaborator" : "staff",
          active: p.active !== false,
        });
      else
        s.members.push({
          id: crypto.randomUUID(),
          name,
          hourly_rate: rate,
          role: p.role === "admin" ? "admin" : p.role === "collaborator" ? "collaborator" : "staff",
          consignment_fee: 4000000,
          active: true,
          color: "#8d9daa",
        });
      audit("member", name);
      break;
    }
    case "settings":
      needAdmin();
      s.settings = settingsSchema.parse(p);
      audit("settings", "Cập nhật cấu hình");
      break;
    case "order_assign": {
      needAdmin();
      const id = String(p.id);
      const user_id = String(p.user_id);
      const order = s.orders.find((x) => x.id === id);
      if (!order) throw Error("Không tìm thấy đơn hàng.");
      order.user_id = user_id;
      audit("order_assign", `${id} -> ${user_id}`);
      break;
    }
    default:
      throw Error("Thao tác không được hỗ trợ.");
  }
  return s;
}
export function staffSnapshot(s: Snapshot): Snapshot {
  if (s.user.role === "admin") return s;
  const shift = s.shifts.find(
    (x) => x.user_id === s.user.id && x.status === "open",
  );
  return {
    ...s,
    members: [s.user],
    products: s.products.filter(p => s.user.role !== "collaborator" || p.collaborator_id === s.user.id).map(({ cost, ...p }) => {
      void cost;
      return p;
    }),
    orders: s.orders.filter(
      (o) => s.user.role !== "collaborator" && o.user_id === s.user.id && o.shift_id === shift?.id,
    ).map(({cost_total,...o})=>{void cost_total;return o;}),
    shifts: s.shifts.filter(
      (x) => x.user_id === s.user.id && x.status === "open",
    ),
    expenses: [],
    movements: [],
    audit: [],
    pay_rules:[],payroll_periods:[],devices:[],
    consignment_fees: s.user.role === "collaborator" ? s.consignment_fees?.filter(item => item.collaborator_id === s.user.id) : [],
    collaborator_spending: s.user.role === "collaborator" ? s.collaborator_spending?.filter(item => item.collaborator_id === s.user.id) : [],
    consignment_requests: s.user.role === "collaborator" ? s.consignment_requests?.filter(item => item.collaborator_id === s.user.id) : [],
  };
}
export function receiptText(order: Order) {
  return `${order.number}\n${order.lines.map((l) => `${l.name} x${l.quantity}: ${l.price * l.quantity}`).join("\n")}\nTổng: ${order.total}`;
}
import {operations} from './operations';

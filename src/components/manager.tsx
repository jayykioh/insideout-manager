"use client";
/* eslint-disable @next/next/no-img-element */
import {
  Suspense,
  useEffect,
  useState,
  useRef,
  type FormEvent,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { IconButton, Empty, Field, Modal, ProductArt } from "@/components/ui";
import { Stat, ShiftTable } from "@/components/shared/stat-shift";
import NumberFlow from "@number-flow/react";
import { ProductFields } from "@/components/shared/product-fields";
const OperationsPanel = dynamic(() => import("./operations-panel"), {
  loading: () => <div className="skeleton" aria-label="Đang tải" />,
});
const Reports = dynamic(() => import("./reports"), {
  loading: () => <div className="skeleton" aria-label="Đang tải báo cáo" />,
});
const ConsignmentPanel = dynamic(() => import("./consignment-panel"), {
  loading: () => <div className="skeleton" aria-label="Đang tải ký gửi" />,
});
const ReconciliationPanel = dynamic(() => import("./reconciliation-panel"), {
  loading: () => <div className="skeleton" aria-label="Đang tải đối chiếu" />,
});
import {
  ArrowUpRight,
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronRight,
  Clock,
  Cloud as CloudCheck,
  CloudOff,
  CreditCard,
  Download,
  Grid2X2,
  History,
  LayoutDashboard,
  LogOut,
  Minus,
  Plus,
  Pencil,
  Search,
  Settings as SettingsIcon,
  ShoppingBag,
  Package,
  SlidersHorizontal,
  Sun,
  Moon,
  Trash2,
  UserCircle,
  X,
  RefreshCw,
  Printer,
  AlertCircle,
  Banknote,
  Calendar,
  ChevronDown,
  QrCode,
  ShieldCheck,
  LockKeyhole,
  XCircle,
} from "lucide-react";
import type {
  Snapshot,
  Product,
  Order,
  Command,
  Member,
  Checkout,
} from "@/lib/types";
import { businessDay, date, expectedCash, money, payroll } from "@/lib/domain";
import { netLineAmounts } from "@/lib/report-metrics";
import { SmartMoneyInput } from "./shared/smart-money-input";
import {
  demoLogin,
  execute,
  isDemo,
  lock,
  pending,
  profiles,
  submitCheckout,
  request,
  retryPending,
  snapshot,
  syncQueue,
  type Pending,
} from "@/lib/client";
import {
  getPermission,
  ensurePushSubscription,
  requestPermission,
  notifyCheckout,
  notifyCancel,
  notifyShiftOpen,
  notifyShiftClose,
  notifyExpense,
  notifySync,
  type NotifPermission,
} from "@/lib/notifications";

const navigation = [
  { href: "/pos", label: "Bán hàng", icon: ShoppingBag },
  { href: "/orders", label: "Đơn hàng", icon: History },
  { href: "/shift", label: "Ca làm việc", icon: Clock },
  { href: "/reports", label: "Báo cáo", icon: LayoutDashboard, admin: true },
  { href: "/admin/products", label: "Quản lý", icon: SettingsIcon, admin: true },
  { href: "/collaborator", label: "Ký gửi", icon: Package },
  { href: "/collaborator/reports", label: "Báo cáo", icon: LayoutDashboard },
];

const CollaboratorReports = dynamic(() => import("./collaborator-reports"));
const adminTabs = [
  { href: "/admin/products", label: "Sản phẩm" },
  { href: "/admin/staff", label: "Nhân sự" },
  { href: "/admin/consignment", label: "Ký gửi" },
  { href: "/admin/reconciliation", label: "Đối chiếu" },
  { href: "/admin/payroll", label: "Bảng lương" },
  { href: "/admin/attendance", label: "Chấm công" },
  { href: "/finance", label: "Thu chi" },
  { href: "/admin/settings", label: "Cài đặt" },
];
const titles: Record<string, [string, string]> = {
  "/admin/payroll": [
    "Bảng lương",
    "Rõ ràng từng giờ làm, trọn vẹn từng đóng góp.",
  ],
  "/admin/attendance": [
    "Chấm công",
    "Đối chiếu và điều chỉnh giờ làm thực tế.",
  ],
  "/pos": ["Bán hàng", "Một ngày mới. Những kết nối mới."],
  "/orders": ["Đơn hàng", "Mọi giao dịch, trong tầm tay."],
  "/shift": ["Ca làm việc", "Bắt đầu gọn gàng. Kết thúc rõ ràng."],
  "/attendance": ["Ca làm việc", "Thời gian và đóng góp của bạn."],
  "/reports": ["Tổng quan", "Nhìn lại hôm nay, chuẩn bị cho ngày mai."],
  "/admin/products": ["Sản phẩm", "Những điều làm nên Inside Out."],
  "/admin/inventory": ["Sản phẩm", "Từng sản phẩm, từng chuyển động."],
  "/admin/staff": ["Nhân sự", "Cùng nhau làm nên một ngày tốt hơn."],
  "/finance": ["Thu chi", "Rõ ràng trong từng khoản thu, chi."],
  "/admin/settings": ["Cài đặt", "Một không gian làm việc theo cách của bạn."],
  "/profile": ["Tài khoản", "Thông tin hồ sơ và bảo mật của bạn."],
  "/collaborator/reports": ["Báo cáo ký gửi", "Doanh thu và lịch sử người bán sản phẩm của bạn."],
  "/collaborator": ["Ký gửi của tôi", "Sản phẩm, doanh thu và phí ký gửi."],
  "/admin/consignment": ["Ký gửi", "Theo dõi sản phẩm và đối soát với cộng tác viên."],
  "/admin/reconciliation": ["Đối chiếu số dư", "Chốt tiền mặt và tiền tech theo từng mốc."],
};
const paymentNames: Record<Order["payment_method"], string> = {
  cash: "Tiền mặt",
  bank_transfer: "Chuyển khoản",
  card: "Quẹt thẻ",
};

function OrdersDateSync({ onDate }: { onDate: (d: string | null) => void }) {
  const searchParams = useSearchParams();
  const dateParam = searchParams.get("date");
  useEffect(() => {
    onDate(dateParam);
  }, [dateParam, onDate]);
  return null;
}

export default function Manager() {
  const path = usePathname();
  const router = useRouter();
  const [data, setData] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [theme, setTheme] = useState("dark");
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const checkoutInFlight = useRef(false);
  const [notifPerm, setNotifPerm] = useState<NotifPermission>("default");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Tất cả");
  const [saleFilter, setSaleFilter] = useState<"all" | "shop" | "collaborator">("all");
  const [collaboratorFilter, setCollaboratorFilter] = useState("all");
  const [posSort, setPosSort] = useState<
    "default" | "consignment_first" | "shop_first" | "price_asc" | "price_desc" | "stock_desc"
  >("default");

  const [discount, setDiscount] = useState("");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [method, setMethod] = useState<"cash" | "transfer" | "card">("cash");
  const [receipt, setReceipt] = useState<Order | null>(null);
  const [ordersDate, setOrdersDate] = useState<string | null>(null);
  const [ordersStatus, setOrdersStatus] = useState<"all" | "completed" | "cancelled">("all");
  const [editingCartPrice, setEditingCartPrice] = useState<{
    product: Product;
    value: string;
  } | null>(null);
  const [editPayment, setEditPayment] = useState<Order | null>(null);
  const [editCash, setEditCash] = useState("");
  const [editTransfer, setEditTransfer] = useState("");
  const [editCard, setEditCard] = useState("");
  const [paymentEditError, setPaymentEditError] = useState("");
  const [cancelingOrder, setCancelingOrder] = useState<Order | null>(null);
  const [modal, setModal] = useState<
    | "product"
    | "stock"
    | "expense"
    | "member"
    | "shift-open"
    | "shift-close"
    | "queue"
    | "change-pin"
    | "qr"
    | null
  >(null);
  const [editing, setEditing] = useState<Product | Member | null>(null);
  const [memberRole, setMemberRole] = useState<Member["role"]>("staff");
  const [mobileCart, setMobileCart] = useState(false);
  const [dialog, setDialog] = useState<{
    title: string;
    message: string;
    actionLabel: string;
    action: () => void;
  } | null>(null);

  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const queueRef = useRef(queue);
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  const [, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  // Track notification permission on mount
  useEffect(() => {
    let mounted = true;
    Promise.resolve().then(() => {
      if (mounted) setNotifPerm(getPermission());
    });
    return () => {
      mounted = false;
    };
  }, []);
  const handleRequestNotif = async () => {
    setError('');
    try {
      const perm = await requestPermission(data?.shop_id);setNotifPerm(perm);
      if(perm==='granted'){setPushRegistered(true);setPushError('');setNotice('Đã đăng ký thiết bị nhận thông báo.');}
    }catch(e){setPushRegistered(false);setNotifPerm(getPermission());setError((e as Error).message);}
  };
  const [pushRegistered,setPushRegistered]=useState(false);
  const [pushError,setPushError]=useState('');
  useEffect(()=>{
    let active=true;
    const sync=()=>{
      if(!data?.shop_id||isDemo()||getPermission()!=='granted')return;
      ensurePushSubscription(data.shop_id).then(()=>{if(active){setPushRegistered(true);setPushError('');}}).catch(e=>{if(active){setPushRegistered(false);setPushError((e as Error).message);}});
    };
    sync();window.addEventListener('focus',sync);window.addEventListener('online',sync);
    return()=>{active=false;window.removeEventListener('focus',sync);window.removeEventListener('online',sync);};
  },[data?.shop_id,data?.user.id,notifPerm]);
  const reload = async () => {
    const s = await snapshot(true);
    setData(s);
    setQueue(await pending());
    return s;
  };
  useEffect(() => {
    let alive = true;
    snapshot()
      .then((s) => {
        if (alive) {
          setData(s);
          const saved =
            localStorage.getItem("io-theme-" + s.user.id) || s.settings.theme;
          setTheme(saved);
          document.documentElement.dataset.theme = saved;
          pending().then(setQueue);
        }
      })
      .catch(() => {
        if (alive && !["/login", "/profiles"].includes(path))
          router.replace("/login");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [path, router]);
  useEffect(() => {
    if (path === "/") {
      if (data?.user.role) router.replace(data.user.role === "collaborator" ? "/collaborator" : "/pos");
    }
    if (data?.user.role === "collaborator" && !["/", "/collaborator", "/collaborator/reports", "/pos", "/orders", "/profile", "/login", "/profiles"].includes(path)) router.replace("/collaborator");
    if (data?.user.role === "staff" && (path.startsWith("/admin") || (["/reports", "/finance"].includes(path) || path.startsWith("/collaborator")))) router.replace("/pos");
    if (data?.user.role === "admin" && path.startsWith("/collaborator")) router.replace("/admin/consignment");
  }, [path, router, data?.user.role]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js").catch(() => { });
      } else {
        navigator.serviceWorker
          .getRegistrations()
          .then((registrations) =>
            Promise.all(registrations.map((registration) => registration.unregister())),
          )
          .then(() =>
            caches
              .keys()
              .then((keys) =>
                Promise.all(
                  keys
                    .filter((key) => key.startsWith("io-") || key.startsWith("workbox-"))
                    .map((key) => caches.delete(key)),
                ),
              ),
          )
          .catch(() => { });
      }
    }
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    if (!online) return;
    const run = async () => {
      const currentData = dataRef.current;
      if (!currentData) return;
      try {
        await syncQueue(currentData);
        const fresh = await snapshot();
        const newOrders = fresh.orders.filter(
          (o) => !currentData.orders.some((prev) => prev.id === o.id) && o.user_id !== currentData.user.id
        );
        const newExpenses = fresh.expenses.filter(
          (e) => !currentData.expenses.some((prev) => prev.id === e.id)
        );
        for (const o of newOrders) {
          const m = fresh.members.find((x) => x.id === o.user_id)?.name || "Nhân viên";
          notifyCheckout(money(o.total), paymentNames[o.payment_method] + " (" + m + ")");
        }
        for (const e of newExpenses) {
          notifyExpense(e.note, money(e.amount));
        }
        setData(fresh);
        setQueue(await pending());
      } catch {
        /* A locked or disconnected session keeps its durable outbox. */
      }
    };
    const synced = (event: MessageEvent) => {
      if (event.data?.type === "OUTBOX_SYNCED") {
        const prevCount = queueRef.current.length;
        snapshot()
          .then(setData)
          .catch(() => { });
        pending()
          .then((q) => {
            setQueue(q);
            const synced = prevCount - q.length;
            if (synced > 0) notifySync(synced);
          })
          .catch(() => { });
      }
    };
    navigator.serviceWorker?.addEventListener("message", synced);
    run();
    window.addEventListener("focus", run);
    const timer = setInterval(run, 30000);
    return () => {
      window.removeEventListener("focus", run);
      navigator.serviceWorker?.removeEventListener("message", synced);
      clearInterval(timer);
    };
  }, [online]);
  // Idle timer completely removed by user request
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(""), 4000);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  async function mutate(command: Command) {
    setError("");
    setBusy(true);
    try {
      await execute(command);
      await reload();
      setModal(null);
      setNotice("Đã lưu thay đổi.");
      // Fire relevant notifications
      if (command.type === "open_shift") notifyShiftOpen();
      if (command.type === "close_shift") {
        notifyShiftClose(data?.user.name || "Bạn");
      }
      if (command.type === "expense") {
        notifyExpense(
          String((command.payload as { note?: string }).note ?? ""),
          money(Number((command.payload as { amount?: number }).amount ?? 0)),
        );
      }
      if (command.type === "cancel") {
        const orderId = String((command.payload as { id?: string }).id ?? "");
        const reason = String((command.payload as { reason?: string }).reason ?? "");
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            orders: prev.orders.map((o) =>
              o.id === orderId ? { ...o, status: "cancelled", reason } : o
            ),
          };
        });
        const order = data?.orders.find((o) => o.id === orderId);
        notifyCancel(order?.number ?? orderId.slice(0, 8).toUpperCase());
      }
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    if (data) {
      localStorage.setItem("io-theme-" + data.user.id, next);
      execute({ type: "preference", payload: { theme: next } }).catch(() => { });
    }
  }
  async function switchProfile() {
    await lock();
    setData(null);
    setCart({});
    setCustomPrices({});
    router.push("/profiles");
  }
  if (path === "/") {
    return null;
  }
  if (path === "/login" || path === "/profiles")
    return <Login onSuccess={() => router.push("/")} />;
  if (loading || !data)
    return (
      <div className="loading-page">
        <div className="brand-symbol">InsideOut</div>
        <p>SYS/BOOTING...</p>
        <div className="skeleton" />
      </div>
    );
  const admin = data.user.role === "admin";
  const collaborator = data.user.role === "collaborator";
  if (data.user.role === "collaborator" && !["/collaborator", "/collaborator/reports", "/pos", "/orders", "/profile"].includes(path)) return null;
  if (data.user.role === "staff" && (path.startsWith("/admin") || (["/reports", "/finance"].includes(path) || path.startsWith("/collaborator")))) return null;
  if (admin && path.startsWith("/collaborator")) return null;
  const current = admin
    ? undefined
    : data.shifts.find(
      (s) => s.user_id === data.user.id && s.status === "open",
    );
  const isProducts = ["/admin/products", "/admin/inventory"].includes(path);
  const isShift = ["/shift", "/attendance"].includes(path);
  const title = titles[path] || [
    "Không tìm thấy trang",
    "Quay về bán hàng để tiếp tục.",
  ];
  const lines = Object.entries(cart)
    .map(([id, quantity]) => {
      const product = data.products.find((p) => p.id === id)!;
      return {
        product,
        quantity,
        price: product ? (customPrices[id] ?? product.price) : 0,
      };
    })
    .filter((l) => l.product);
  const subtotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const discountVal = discount === "" ? 0 : Number(discount);
  const total = subtotal - discountVal;
  const itemCount = lines.reduce((s, l) => s + l.quantity, 0);
  const availableStock = (product: Product) => product.stock - (product.reserved_stock || 0);
  const activeProducts = data.products.filter((p) => p.active);
  const posCategories = [
    "Tất cả",
    ...new Set(activeProducts.map((p) => p.category)),
  ];
  const consignmentCount = activeProducts.filter(
    (p) => p.sale_type === "collaborator",
  ).length;
  const posCollaborators = data.members.filter(
    (m) =>
      m.role === "collaborator" &&
      activeProducts.some((p) => p.sale_type === "collaborator" && p.collaborator_id === m.id),
  );
  const searchQuery = search.trim().toLowerCase();
  const filteredProducts = activeProducts.filter((p) => {
    if (category !== "Tất cả" && p.category !== category) return false;
    if (saleFilter === "shop" && p.sale_type === "collaborator") return false;
    if (saleFilter === "collaborator") {
      if (p.sale_type !== "collaborator") return false;
      if (collaboratorFilter !== "all" && p.collaborator_id !== collaboratorFilter) {
        return false;
      }
    }
    if (
      searchQuery &&
      !(p.name + " " + p.sku + " " + p.variant).toLowerCase().includes(searchQuery)
    ) {
      return false;
    }
    return true;
  });
  const selected =
    posSort === "default"
      ? filteredProducts
      : [...filteredProducts].sort((a, b) => {
          if (posSort === "consignment_first") {
            return (
              (b.sale_type === "collaborator" ? 1 : 0) -
              (a.sale_type === "collaborator" ? 1 : 0)
            );
          }
          if (posSort === "shop_first") {
            return (
              (a.sale_type === "collaborator" ? 1 : 0) -
              (b.sale_type === "collaborator" ? 1 : 0)
            );
          }
          if (posSort === "price_asc") return a.price - b.price;
          if (posSort === "price_desc") return b.price - a.price;
          return availableStock(b) - availableStock(a);
        });
  const hasPosFilter =
    Boolean(searchQuery) ||
    category !== "Tất cả" ||
    saleFilter !== "all" ||
    collaboratorFilter !== "all" ||
    posSort !== "default";
  const resetPosFilters = () => {
    setSearch("");
    setCategory("Tất cả");
    setSaleFilter("all");
    setCollaboratorFilter("all");
    setPosSort("default");
  };
  const today = businessDay(new Date().toISOString());
  const sales = data.orders.filter((o) => o.status === "completed");
  const todaySales = sales.filter((o) => businessDay(o.created_at) === today);
  const removeCartLine = (id: string) => {
    if (checkoutInFlight.current) return;
    setCart((old) => {
      const next = { ...old };
      delete next[id];
      return next;
    });
    setCustomPrices((old) => {
      const next = { ...old };
      delete next[id];
      return next;
    });
    if (lines.length === 1) {
      setDiscount("");
      setNote("");
      setShowNote(false);
      setMethod("cash");
      setMobileCart(false);
    }
  };
  const changeQty = (id: string, delta: number) => {
    if (checkoutInFlight.current) return;
    const product = data.products.find((p) => p.id === id);
    if (delta > 0 && (!product || (cart[id] || 0) + delta > Math.min(availableStock(product), 999))) {
      setError("Số lượng không được vượt quá tồn kho hoặc 999 sản phẩm mỗi dòng.");
      return;
    }
    if (delta < 0 && cart[id] === 1) {
      removeCartLine(id);
      return;
    }
    setCart((old) => {
      const next = { ...old };
      next[id] = Math.max(0, (next[id] || 0) + delta);
      if (!next[id]) delete next[id];
      return next;
    });
  };
  async function checkout() {
    if (checkoutInFlight.current || !lines.length) return;
    if (!current && !admin && !collaborator) return;
    checkoutInFlight.current = true;
    setBusy(true);
    setError("");
    const id = crypto.randomUUID();
    const cashAmount = method === "cash" ? total : 0;
    const transferAmount = method === "transfer" ? total : 0;
    const cardVal = method === "card" ? total : 0;

    const payload: Checkout = {
      id,
      shift_id: current?.id,
      lines: lines.map((l) => ({
        product_id: l.product.id,
        quantity: l.quantity,
        price: l.price,
      })),
      cash: cashAmount,
      transfer: transferAmount,
      card: cardVal,
      payment_method: method === "transfer" ? "bank_transfer" : method,
      discount: discountVal,
      note,
      occurred_at: new Date().toISOString(),
      offline: !online,
    };
    try {
      if (
        !Number.isSafeInteger(discountVal) ||
        discountVal < 0 ||
        discountVal > subtotal
      )
        throw Error("Giảm giá phải là số nguyên và không vượt quá tạm tính.");
      if (note.trim().length > 500)
        throw Error("Ghi chú không được vượt quá 500 ký tự.");
      if (
        !Number.isSafeInteger(cashAmount) ||
        cashAmount < 0 ||
        cashAmount > total
      )
        throw Error("Số tiền mặt phải nằm trong tổng giá trị đơn.");

      const orderData: Order = {
        id,
        number: "POS-" + id.slice(0, 8).toUpperCase(),
        user_id: data!.user.id,
        shift_id: current?.id,
        created_at: payload.occurred_at,
        total,
        cash: payload.cash,
        transfer: payload.transfer,
        card: payload.card,
        payment_method: payload.payment_method,
        discount: payload.discount,
        note: payload.note,
        status: "completed",
        sync: "pending",
        lines: lines.map(({ product, quantity, price }) => ({
          product_id: product.id,
          name: product.name,
          variant: product.variant,
          price: price,
          quantity,
          collaborator_id: product.collaborator_id,
        })),
      };

      const delivered = await submitCheckout(data!, payload, orderData);
      orderData.sync = delivered ? undefined : "pending";
      setData((prev) => {
        if (!prev) return prev;
        const existing = prev.orders.find((order) => order.id === id);
        // Polling or a service worker may already have returned this order.
        if (existing) return prev;
        const newProducts = prev.products.map((p) => {
          const inCart = lines.find((l) => l.product.id === p.id);
          if (inCart) return delivered
            ? { ...p, stock: p.stock - inCart.quantity }
            : { ...p, reserved_stock: (p.reserved_stock || 0) + inCart.quantity };
          return p;
        });
        return { ...prev, orders: [orderData, ...prev.orders], products: newProducts };
      });
      setReceipt(null);
      setCart({});
      setCustomPrices({});
      setDiscount("");
      setNote("");
      setShowNote(false);
      setMethod("cash");
      setMobileCart(false);
      setSearch("");
      setOrdersStatus("all");
      const orderDay = businessDay(payload.occurred_at);
      setOrdersDate(orderDay);
      setNotice(delivered ? "Thanh toán thành công." : "Đơn đã lưu trên thiết bị, chờ đồng bộ.");
      if (delivered) notifyCheckout(money(total), paymentNames[payload.payment_method]);
      router.push(`/orders?date=${orderDay}`);
      if (delivered) reload().catch(console.error);
      else pending().then(setQueue).catch(console.error);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      checkoutInFlight.current = false;
      setBusy(false);
    }
  }
  async function submitForm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (key: string) => String(f.get(key) || "");
    const num = (key: string) => Number(f.get(key));
    if (modal === "change-pin") {
      try {
        await request("auth/change-pin", { old_pin: str("old_pin"), new_pin: str("new_pin") });
        setModal(null);
        setNotice("Đổi mã PIN thành công.");
      } catch (e) {
        setError((e as Error).message);
      }
      return;
    }
    if (modal === "product")
      await mutate({
        type: "product",
        payload: {
          id: editing?.id,
          name: str("name"),
          sku: str("sku"),
          category: str("category"),
          variant: str("variant"),
          price: num("price"),
          cost: num("cost"),
          stock: num("stock"),
          expected_stock: editing ? num("expected_stock") : undefined,
          active: true,
          color: str("color"),
          kind: str("kind"),
          sale_type: str("sale_type"),
          collaborator_id: str("collaborator_id") || null,
        },
      });
    if (modal === "stock")
      await mutate({
        type: "stock",
        payload: {
          id: editing?.id,
          quantity: num("quantity"),
          reason: str("reason"),
        },
      });
    if (modal === "expense")
      await mutate({
        type: "expense",
        payload: {
          amount: num("amount"),
          category: str("category"),
          note: str("note"),
          payment_method: str("payment_method"),
        },
      });
    if (modal === "member")
      await mutate({
        type: "member",
        payload: {
          id: editing?.id,
          name: str("name"),
          hourly_rate: num("hourly_rate"),
          role: str("role"),
          active: true,
          pin: str("pin"),
        },
      });
    if (modal === "shift-open")
      await mutate({
        type: "open_shift",
        payload: { opening_cash: num("opening_cash") },
      });
    if (modal === "shift-close")
      await mutate({
        type: "close_shift",
        payload: {
          id: current?.id,
          actual_cash: num("actual_cash"),
          note: str("note"),
        },
      });
  }
  const cartPanel = (
    <>
      <div className="cart-heading">
        <div>
          <h2>Đơn hàng mới</h2>
          <span>{itemCount} sản phẩm đang chọn</span>
        </div>
      </div>
      <div className="cart-lines custom-scroll">
        {lines.length ? (
          lines.map(({ product: p, quantity, price }) => (
            <div className="cart-line" key={p.id}>
              <ProductArt product={p} small />
              <div className="cart-line-info">
                <strong>{p.name}</strong>
                <span>{p.variant}</span>
                <div className="quantity">
                  <button
                    type="button"
                    aria-label={"Giảm " + p.name}
                    disabled={busy}
                    onClick={() => changeQty(p.id, -1)}
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    key={quantity}
                    type="number"
                    min="1"
                    max={Math.min(availableStock(p), 999)}
                    step="1"
                    aria-label={"Số lượng " + p.name}
                    disabled={busy}
                    defaultValue={quantity}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                    }}
                    onBlur={(event) => {
                      const next = Number(event.currentTarget.value);
                      if (Number.isInteger(next) && next >= 1 && next <= Math.min(availableStock(p), 999)) {
                        setCart((old) => ({ ...old, [p.id]: next }));
                      } else {
                        event.currentTarget.value = String(quantity);
                        setError("Số lượng phải từ 1 đến tồn kho hiện có, tối đa 999.");
                      }
                    }}
                  />
                  <button
                    type="button"
                    aria-label={"Tăng " + p.name}
                    disabled={busy || quantity >= Math.min(availableStock(p), 999)}
                    onClick={() => changeQty(p.id, 1)}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
              <div className="cart-line-price-col">
                <span className="money cart-line-subtotal">
                  {money(price * quantity)}
                </span>
                <div className="cart-line-utilities">
                  {admin && (
                    <button
                      type="button"
                      className="cart-edit-price-btn"
                      disabled={busy}
                      onClick={() =>
                        setEditingCartPrice({ product: p, value: String(price) })
                      }
                    >
                      <Pencil size={11} />
                      <span>{customPrices[p.id] !== undefined ? "Đã sửa" : "Sửa giá"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="cart-remove-item"
                    disabled={busy}
                    aria-label={`Xóa ${p.name} khỏi đơn`}
                    onClick={() => removeCartLine(p.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))
        ) : (
          <Empty
            title="Bắt đầu một đơn hàng"
            detail="Chọn sản phẩm để thêm vào giỏ."
          />
        )}
      </div>
      <div className="cart-bottom">
        {discountVal > 0 && (
          <div className="cart-summary-compact">
            <div className="cart-summary-pair">
              <span>Tạm tính</span>
              <strong className="money">{money(subtotal)}</strong>
            </div>
          </div>
        )}

        <div className="cart-fields">
          <div className="field">
            <label htmlFor="pos-discount">Giảm giá (₫)</label>
            <SmartMoneyInput
              id="pos-discount"
              disabled={busy}
              type="number"
              min="0"
              max={subtotal}
              maxAmount={subtotal}
              value={discount}
              onValueChange={setDiscount}
              placeholder="0 ₫"
            />
          </div>
          {showNote || note ? (
            <Field label="Ghi chú">
              <input
                type="text"
                placeholder="VD: Khách hàng VIP..."
                disabled={busy}
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
                autoFocus={!note}
              />
            </Field>
          ) : (
            <button
              type="button"
              className="cart-note-trigger"
              onClick={() => setShowNote(true)}
            >
              <Plus size={13} />
              <span>Thêm ghi chú đơn hàng</span>
            </button>
          )}
        </div>

        <div className="payment-methods cart-payment-methods" role="radiogroup" aria-label="Phương thức thanh toán">
          {[
            { id: "cash" as const, label: "Tiền mặt", icon: Banknote },
            { id: "transfer" as const, label: "Chuyển khoản", icon: QrCode },
            { id: "card" as const, label: "Quẹt thẻ", icon: CreditCard },
          ].map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              role="radio"
              disabled={busy}
              aria-checked={method === id}
              className={method === id ? "selected" : ""}
              onClick={() => {
                setMethod(id);
                if (id === "transfer") setModal("qr");
              }}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {method === "transfer" && (
          <button
            type="button"
            className="cart-qr-banner"
            onClick={() => setModal("qr")}
          >
            <img
              src="/momo-insideout.jpg"
              alt="Mã chuyển khoản MoMo Inside Out"
              className="cart-qr-thumb"
            />
            <div className="cart-qr-meta">
              <strong>Mã QR chuyển khoản</strong>
              <span>Nhấn để phóng to &amp; kiểm tra giao dịch</span>
            </div>
            <ArrowUpRight size={15} />
          </button>
        )}

        <div className="cart-total-block">
          <div className="total-row">
            <strong>Tổng cộng</strong>
            <strong>{money(total)}</strong>
          </div>
        </div>

        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}

        <div className="cart-action-bar">
          <button
            type="button"
            className="secondary cart-print-btn"
            onClick={() => window.print()}
            disabled={!itemCount}
          >
            <Printer size={16} />
            <span>In bill</span>
          </button>
          <button
            type="button"
            className="primary cart-checkout-btn"
            disabled={!itemCount || busy}
            data-state={busy ? "loading" : undefined}
            onClick={() => {
              if (!current && !admin && !collaborator) {
                setModal("shift-open");
                return;
              }
              checkout();
            }}
          >
            <span>{busy ? "Đang lưu đơn…" : "Thanh toán"}</span>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </>
  );
  return (
    <div className="app-shell">
      <Suspense fallback={null}>
        <OrdersDateSync onDate={setOrdersDate} />
      </Suspense>
      <a className="skip-link" href="#main">
        Đến nội dung
      </a>
      <aside className="sidebar">
        <Link className="brand" href={data.user.role === "collaborator" ? "/collaborator" : "/pos"}>
          <div className="brand-symbol">
            <span className="full-logo">InsideOut</span>
            <span className="short-logo">IO</span>
          </div>
        </Link>
        <nav>
          {navigation
            .filter(
              (n) => data.user.role === "collaborator" ? (n.href.startsWith("/collaborator") || n.href === "/pos" || n.href === "/orders") : !n.href.startsWith("/collaborator") && (!n.admin || admin) && !(admin && n.href === "/shift"),
            )
            .map((n) => (
              <Link
                key={n.href}
                aria-label={n.label}
                href={n.href}
                className={
                  (n.href === "/admin/products"
                    ? path.startsWith("/admin") || path === "/finance"
                    : path === n.href)
                    ? "active"
                    : ""
                }
              >
                <n.icon size={20} strokeWidth={1.6} />
                <span>{n.label}</span>
              </Link>
            ))}
          <button
            className={`mobile-logout ${path === "/profile" ? "active" : ""}`}
            onClick={() => router.push("/profile")}
            aria-label="Tài khoản"
          >
            <UserCircle size={20} strokeWidth={1.6} />
            <span>Tài khoản</span>
          </button>
        </nav>
        <div className="sidebar-footer">
          <button className="user-card" onClick={() => router.push("/profile")}>
            <span className="avatar" style={{ background: data.user.color }}>
              {data.user.name.split(" ").at(-1)?.[0]}
            </span>
            <span>
              <strong>{data.user.name}</strong>
            </span>
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-context">
            <span className="terminal-badge">IO</span>
            <span className="topbar-title">{title[0]}</span>
          </div>
          <div className="top-actions">
            <button className="sync-button" onClick={() => setModal("queue")}>
              {online ? <CloudCheck size={16} /> : <CloudOff size={16} />}
              {queue.length > 0 && <span>{queue.length} chờ đồng bộ</span>}
              {!online && queue.length === 0 && <span>Mất kết nối</span>}
            </button>
            {notifPerm !== "unsupported" && notifPerm !== "granted" && (
              <button
                className="notif-request-btn"
                onClick={handleRequestNotif}
                aria-label="Bật thông báo"
                title={notifPerm === "denied" ? "Thông báo bị chặn - hãy bật lại trong trình duyệt" : "Bật thông báo"}
              >
                <Bell size={16} />
                <span className="today-label">
                  {notifPerm === "denied" ? "Thông báo bị chặn" : "Bật thông báo"}
                </span>
              </button>
            )}
            {notifPerm === "granted" && (
              <IconButton label={pushRegistered?'Thiết bị đã đăng ký thông báo':'Đăng ký lại thông báo'} onClick={handleRequestNotif}>
                <Bell size={18} style={{ color: pushRegistered ? "var(--success)" : "var(--warning)" }} />
              </IconButton>
            )}
            <IconButton label="Đổi giao diện" onClick={toggleTheme}>
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </IconButton>
          </div>
        </header>
        {(path.startsWith("/admin") || path === "/finance") && admin && (
          <div className="admin-tabs">
            {adminTabs.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                className={path === t.href ? "active" : ""}
              >
                {t.label}
              </Link>
            ))}
          </div>
        )}
        <main id="main" className={path === "/pos" ? "main pos-main" : "main"}>
          <div className="page-heading">
            <div>
              <div className="eyebrow">INSIDE OUT MANAGER</div>
              <h1>
                {title[0]}
              </h1>
              <p>{title[1]}</p>
            </div>
            {path === "/pos" ? (
              <div className="sales-today">
                <div className="sales-today-metric">
                  <span>Doanh thu hôm nay</span>
                  <strong>
                    <NumberFlow
                      value={todaySales.reduce((s, o) => s + o.total, 0)}
                      locales="vi-VN"
                      format={{ style: "currency", currency: "VND", maximumFractionDigits: 0 }}
                    />
                  </strong>
                </div>
                <Link
                  href={`/orders?date=${today}`}
                  className="sales-today-link"
                  title="Xem đơn hàng hôm nay"
                >
                  <span>
                    <NumberFlow value={todaySales.length} /> đơn hoàn thành
                  </span>
                  <ArrowUpRight size={13} />
                </Link>
              </div>
            ) : path === "/orders" ? (
              <div className="sales-today">
                <div className="sales-today-metric">
                  <span>
                    {ordersDate && ordersDate !== today
                      ? `Doanh thu ${ordersDate.split("-").reverse().join("/")}`
                      : "Doanh thu hôm nay"}
                  </span>
                  <strong>
                    <NumberFlow
                      value={sales
                        .filter(
                          (o) =>
                            businessDay(o.created_at) === (ordersDate || today),
                        )
                        .reduce((s, o) => s + o.total, 0)}
                      locales="vi-VN"
                      format={{ style: "currency", currency: "VND", maximumFractionDigits: 0 }}
                    />
                  </strong>
                </div>
                <Link href="/pos" className="sales-today-link">
                  <span>Bán hàng mới</span>
                  <ArrowUpRight size={13} />
                </Link>
              </div>
            ) : isProducts ? (
              <button
                className="primary"
                onClick={() => {
                  setEditing(null);
                  setModal("product");
                }}
              >
                <Plus size={17} />
                Thêm sản phẩm
              </button>
            ) : path === "/finance" ? (
              <button className="primary" onClick={() => setModal("expense")}>
                <Plus size={17} />
                Ghi chi phí
              </button>
            ) : path === "/admin/staff" ? (
              <button
                className="primary"
                onClick={() => {
                  setEditing(null);
                  setMemberRole("staff");
                  setModal("member");
                }}
              >
                <Plus size={17} />
                Thêm thành viên
              </button>
            ) : null}
          </div>
          {error && (
            <div className="alert" role="alert">
              <AlertCircle size={18} />
              {error}
              <IconButton label="Đóng lỗi" onClick={() => setError("")}>
                <X size={16} />
              </IconButton>
            </div>
          )}
          {pushError && <p className="form-error" role="status">Thông báo: {pushError} <button className="text-button" onClick={handleRequestNotif}>Thử lại</button></p>}
          {!admin &&
            (path.startsWith("/admin") ||
              path === "/reports" ||
              path === "/finance") ? (
            <Empty
              title="Khu vực dành cho quản lý"
              detail="Chọn tài khoản quản lý để tiếp tục."
              action={
                <button className="primary" onClick={switchProfile}>
                  Đổi hồ sơ
                </button>
              }
            />
          ) : (
            <>
              {path === "/pos" && (
                <div className="pos-layout">
                  <section className="catalog">
                    <div className="catalog-toolbar">
                      <label className="search">
                        <Search size={18} />
                        <input
                          aria-label="Tìm sản phẩm"
                          placeholder="Tìm tên sản phẩm, mã SKU…"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                        {search ? (
                          <button
                            type="button"
                            className="search-clear"
                            aria-label="Xóa từ khóa"
                            onClick={() => setSearch("")}
                          >
                            <X size={14} />
                          </button>
                        ) : (
                          <kbd>/</kbd>
                        )}
                      </label>
                      {hasPosFilter && (
                        <button
                          type="button"
                          className="catalog-reset-btn"
                          onClick={resetPosFilters}
                          title="Đặt lại bộ lọc"
                        >
                          <X size={15} />
                          <span>Đặt lại</span>
                        </button>
                      )}
                    </div>
                    <div className="category-tabs" role="tablist" aria-label="Danh mục sản phẩm">
                      {posCategories.map((c) => {
                        const count =
                          c === "Tất cả"
                            ? activeProducts.length
                            : activeProducts.filter((p) => p.category === c).length;
                        return (
                          <button
                            type="button"
                            role="tab"
                            aria-selected={category === c}
                            className={category === c ? "selected" : ""}
                            key={c}
                            onClick={() => setCategory(c)}
                          >
                            {c === "Tất cả" && <Grid2X2 size={14} />}
                            <span>{c}</span>
                            <span className="category-tab-count">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="catalog-controls">
                      {consignmentCount > 0 && (
                        <div className="pos-source-group" role="group" aria-label="Nguồn hàng">
                          {[
                            { id: "all" as const, label: "Tất cả" },
                            { id: "shop" as const, label: "Cửa hàng" },
                            {
                              id: "collaborator" as const,
                              label: `Ký gửi (${consignmentCount})`,
                            },
                          ].map((opt) => (
                            <button
                              type="button"
                              key={opt.id}
                              className={saleFilter === opt.id ? "active" : ""}
                              onClick={() => {
                                setSaleFilter(opt.id);
                                if (opt.id !== "collaborator") {
                                  setCollaboratorFilter("all");
                                }
                              }}
                            >
                              {opt.id === "collaborator" && <Package size={13} />}
                              <span>{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {saleFilter === "collaborator" && posCollaborators.length > 1 && (
                        <div className="pos-sort-wrap">
                          <select
                            aria-label="Lọc cộng tác viên ký gửi"
                            className="pos-sort-select"
                            value={collaboratorFilter}
                            onChange={(e) => setCollaboratorFilter(e.target.value)}
                          >
                            <option value="all">Mọi ký gửi</option>
                            {posCollaborators.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                          <ChevronDown size={14} className="pos-sort-chevron" />
                        </div>
                      )}
                      <div className="pos-sort-wrap pos-sort-right">
                        <SlidersHorizontal size={13} className="pos-sort-icon" />
                        <select
                          aria-label="Sắp xếp sản phẩm"
                          className="pos-sort-select with-icon"
                          value={posSort}
                          onChange={(e) =>
                            setPosSort(e.target.value as typeof posSort)
                          }
                        >
                          <option value="default">Mặc định</option>
                          {consignmentCount > 0 && (
                            <option value="consignment_first">Ký gửi lên đầu</option>
                          )}
                          {consignmentCount > 0 && (
                            <option value="shop_first">Cửa hàng lên đầu</option>
                          )}
                          <option value="price_asc">Giá: Thấp → Cao</option>
                          <option value="price_desc">Giá: Cao → Thấp</option>
                          <option value="stock_desc">Tồn kho nhiều nhất</option>
                        </select>
                        <ChevronDown size={14} className="pos-sort-chevron" />
                      </div>
                    </div>
                    <div className="catalog-meta">
                      <span>
                        Hiển thị <b>{selected.length}</b> / {activeProducts.length} sản phẩm
                      </span>
                      {hasPosFilter && (
                        <button
                          type="button"
                          className="catalog-meta-clear"
                          onClick={resetPosFilters}
                        >
                          Xóa bộ lọc
                        </button>
                      )}
                    </div>
                    <div className="product-grid">
                      {selected.map((p) => (
                        <button
                          type="button"
                          disabled={busy || availableStock(p) <= 0}
                          className={
                            "product-card" + (cart[p.id] ? " in-cart-card" : "")
                          }
                          key={p.id}
                          onClick={() => {
                            if ((cart[p.id] || 0) >= availableStock(p)) {
                              setNotice("Đã đạt số lượng tồn kho.");
                              return;
                            }
                            changeQty(p.id, 1);
                          }}
                        >
                          <div className="art-wrap">
                            <ProductArt product={p} />
                            <span
                              className={
                                "stock-badge " + (availableStock(p) <= 5 ? "low" : "")
                              }
                            >
                              {availableStock(p) <= 0 ? "Hết hàng" : "Còn " + availableStock(p)}
                            </span>
                            <span className="add-product">
                              <Plus size={18} />
                            </span>
                            {!!cart[p.id] && (
                              <span className="in-cart">
                                <Check size={12} />
                                {cart[p.id]}
                              </span>
                            )}
                          </div>
                          <div className="product-info">
                            <h3>{p.name}</h3>
                            {p.sale_type === "collaborator" && <span className="product-consignment-label">Ký gửi</span>}
                            <p>{p.variant}</p>
                            <div>
                              <strong>{money(p.price)}</strong>
                              <span
                                className="color-swatch"
                                style={{ background: p.color }}
                              />
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                    {!selected.length && (
                      <Empty
                        title="Chưa tìm thấy sản phẩm"
                        detail="Thử tên hoặc mã SKU khác."
                        action={
                          <button
                            type="button"
                            className="secondary"
                            onClick={resetPosFilters}
                          >
                            Xóa bộ lọc
                          </button>
                        }
                      />
                    )}
                  </section>
                  <aside
                    className={
                      "cart-panel " + (mobileCart ? "mobile-open" : "")
                    }
                  >
                    {mobileCart && (
                      <button
                        className="text-button mobile-close"
                        onClick={() => setMobileCart(false)}
                      >
                        <ArrowLeft size={16} />
                        Chọn tiếp sản phẩm
                      </button>
                    )}
                    {cartPanel}
                  </aside>
                  {!mobileCart && itemCount > 0 && (
                    <button
                      className="mobile-cart-toggle primary"
                      onClick={() => setMobileCart(true)}
                      aria-label="Xem giỏ hàng"
                    >
                      <div className="cart-toggle-left">
                        <span className="cart-toggle-badge">{itemCount}</span>
                        <span className="cart-toggle-text">Giỏ hàng</span>
                      </div>
                      <div className="cart-toggle-right">
                        <strong className="cart-toggle-total">{money(total)}</strong>
                        <ChevronRight size={18} />
                      </div>
                    </button>
                  )}
                </div>
              )}
              {path === "/orders" && (
                <div className="orders-shell">
                  <section className="panel orders-toolbar-card">
                    <div className="section-toolbar orders-toolbar">
                      <div className="orders-toolbar-title">
                        <h2>
                          Lịch sử giao dịch{" "}
                          <span className="count">{data.orders.length}</span>
                        </h2>
                      </div>
                      <label className="search compact">
                        <Search size={16} />
                        <input
                          aria-label="Tìm đơn hàng"
                          placeholder="Tìm mã đơn, sản phẩm, nhân viên…"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                        {search && (
                          <button
                            type="button"
                            className="search-clear"
                            aria-label="Xóa tìm kiếm"
                            onClick={() => setSearch("")}
                          >
                            <X size={14} />
                          </button>
                        )}
                      </label>
                    </div>
                    <div className="orders-filter-bar">
                      <div className="orders-segmented" role="group" aria-label="Lọc theo ngày">
                        <button
                          type="button"
                          className={ordersDate === today ? "active" : ""}
                          onClick={() => router.push(`/orders?date=${today}`)}
                        >
                          <Calendar size={13} />
                          <span>Hôm nay</span>
                        </button>
                        <button
                          type="button"
                          className={!ordersDate ? "active" : ""}
                          onClick={() => router.push("/orders")}
                        >
                          <span>Tất cả ngày</span>
                        </button>
                        {ordersDate && ordersDate !== today && (
                          <button
                            type="button"
                            className="active"
                            onClick={() => router.push("/orders")}
                            title="Bỏ lọc ngày"
                          >
                            <span>
                              {ordersDate.split("-").reverse().join("/")}
                            </span>
                            <X size={12} />
                          </button>
                        )}
                      </div>
                      <div className="orders-segmented" role="group" aria-label="Lọc theo trạng thái">
                        {[
                          { id: "all" as const, label: "Tất cả" },
                          { id: "completed" as const, label: "Hoàn thành" },
                          { id: "cancelled" as const, label: "Đã hủy" },
                        ].map((s) => (
                          <button
                            type="button"
                            key={s.id}
                            className={ordersStatus === s.id ? "active" : ""}
                            onClick={() => setOrdersStatus(s.id)}
                          >
                            <span>{s.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>

                  {(() => {
                    const q = search.trim().toLowerCase();
                    const filtered = data.orders.filter((o) => {
                      if (ordersDate && businessDay(o.created_at) !== ordersDate) {
                        return false;
                      }
                      if (ordersStatus !== "all" && o.status !== ordersStatus) {
                        return false;
                      }
                      if (!q) return true;
                      const sellerName =
                        o.seller_name || data.members.find((m) => m.id === o.user_id)?.name || "";
                      const itemNames = o.lines.map((l) => l.name).join(" ");
                      return (
                        o.number +
                        " " +
                        sellerName +
                        " " +
                        (o.note || "") +
                        " " +
                        itemNames
                      )
                        .toLowerCase()
                        .includes(q);
                    });

                    if (!data.orders.length) {
                      return (
                        <section className="panel">
                          <Empty
                            title="Chưa có đơn hàng"
                            detail={collaborator ? "Đơn có sản phẩm ký gửi của bạn sẽ hiển thị tại đây, kể cả khi nhân viên bán." : "Đơn hàng hoàn thành sẽ được hiển thị tại đây."}
                            action={
                              <Link className="primary" href="/pos">
                                Tạo đơn đầu tiên
                              </Link>
                            }
                          />
                        </section>
                      );
                    }

                    if (!filtered.length) {
                      return (
                        <section className="panel">
                          <Empty
                            title={
                              ordersDate === today
                                ? "Hôm nay chưa có đơn hàng nào"
                                : "Không tìm thấy đơn hàng phù hợp"
                            }
                            detail={
                              ordersDate
                                ? "Thử xem tất cả ngày hoặc tạo đơn bán hàng mới."
                                : "Thử từ khóa hoặc bộ lọc trạng thái khác."
                            }
                            action={
                              <div className="orders-empty-actions">
                                {ordersDate && (
                                  <button
                                    type="button"
                                    className="secondary"
                                    onClick={() => router.push("/orders")}
                                  >
                                    Xem tất cả ngày
                                  </button>
                                )}
                                <Link className="primary" href="/pos">
                                  Tạo đơn mới
                                </Link>
                              </div>
                            }
                          />
                        </section>
                      );
                    }

                    // Group by Month -> ISO businessDay
                    type OrderList = typeof data.orders;
                    const grouped: Record<string, Record<string, OrderList>> = {};
                    filtered.forEach((o) => {
                      const isoDay = businessDay(o.created_at);
                      const [year, month] = isoDay.split("-");
                      const monthKey = `Tháng ${Number(month)}/${year}`;
                      if (!grouped[monthKey]) grouped[monthKey] = {};
                      if (!grouped[monthKey][isoDay]) grouped[monthKey][isoDay] = [];
                      grouped[monthKey][isoDay].push(o);
                    });

                    return (
                      <div className="orders-timeline">
                        {Object.entries(grouped).map(([monthKey, days]) => (
                          <div key={monthKey} className="month-group">
                            {!ordersDate && (
                              <h2 className="orders-month-title">{monthKey}</h2>
                            )}
                            <div className="orders-days-stack">
                              {Object.entries(days).map(([isoDay, ordersInDay]) => {
                                const [, m, d] = isoDay.split("-");
                                const dayLabel =
                                  isoDay === today
                                    ? `Hôm nay · ${d}/${m}`
                                    : `Ngày ${d}/${m}/${isoDay.slice(0, 4)}`;
                                const completedInDay = sales.filter(
                                  (o) => businessDay(o.created_at) === isoDay,
                                );
                                const dayRevenue = completedInDay.reduce(
                                  (sum, o) => sum + o.total,
                                  0,
                                );

                                return (
                                  <div key={isoDay} className="day-group">
                                    <div className="orders-day-header">
                                      <div className="orders-day-heading">
                                        <h4 className="orders-day-label">
                                          {dayLabel}
                                        </h4>
                                        <span className="orders-day-count">
                                          {ordersInDay.length} đơn
                                        </span>
                                      </div>
                                      <span
                                        className={
                                          "orders-day-revenue" +
                                          (dayRevenue === 0 ? " zero" : "")
                                        }
                                        title="Tổng doanh thu ngày từ các đơn hoàn thành"
                                      >
                                        <span className="orders-day-revenue-label">
                                          Doanh thu ngày
                                        </span>
                                        <strong className="money">
                                          {money(dayRevenue)}
                                        </strong>
                                      </span>
                                    </div>
                                    <div className="orders-day-list">
                                      {ordersInDay.map((o) => {
                                        const sellerName =
                                          data.members.find(
                                            (m) => m.id === o.user_id,
                                          )?.name || o.seller_name || "N/A";
                                        const itemTotalQty = o.lines.reduce(
                                          (sum, l) => sum + l.quantity,
                                          0,
                                        );
                                        const firstItem = o.lines[0]?.name;
                                        return (
                                          <button
                                            type="button"
                                            className={
                                              "order-card-row" +
                                              (o.status === "cancelled"
                                                ? " is-cancelled"
                                                : "")
                                            }
                                            key={o.id}
                                            onClick={() => setReceipt(o)}
                                          >
                                            <div className="order-row-main">
                                              <div className="order-row-title">
                                                <span className="order-number-mono">
                                                  {o.number}
                                                </span>
                                                <span className="order-items-preview">
                                                  {itemTotalQty} món
                                                  {firstItem ? ` — ${firstItem}` : ""}
                                                  {o.lines.length > 1
                                                    ? ` +${o.lines.length - 1}`
                                                    : ""}
                                                </span>
                                              </div>
                                              <div className="order-row-meta">
                                                <span className="order-meta-time">
                                                  {new Date(
                                                    o.created_at,
                                                  ).toLocaleTimeString("vi-VN", {
                                                    hour: "2-digit",
                                                    minute: "2-digit",
                                                  })}
                                                </span>
                                                <span>
                                                  {paymentNames[o.payment_method]}
                                                </span>
                                                <span className="order-meta-seller">
                                                  <UserCircle size={13} />
                                                  <span>{sellerName}</span>
                                                </span>
                                              </div>
                                            </div>
                                            <div className="order-row-right">
                                              <div className="order-row-amount">
                                                <strong className="money">
                                                  {money(o.total)}
                                                </strong>
                                                <span
                                                  className={
                                                    "badge " +
                                                    (o.status === "cancelled" || o.sync === "attention"
                                                      ? "danger"
                                                      : o.sync === "pending" ? "warning"
                                                      : "success")
                                                  }
                                                >
                                                  {o.status === "cancelled"
                                                    ? "Đã hủy"
                                                    : o.sync === "attention" ? "Cần xử lý"
                                                    : o.sync === "pending" ? "Chờ đồng bộ"
                                                    : "Hoàn thành"}
                                                </span>
                                              </div>
                                              <ChevronRight
                                                size={17}
                                                className="order-row-chevron"
                                              />
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
              {admin && path === "/shift" && (
                <Empty
                  title="Ca làm việc dành cho nhân viên"
                  detail="Quản lý có thể bán hàng mà không cần chấm công vào hoặc kết ca."
                  action={
                    <Link className="primary" href="/pos">
                      Quay lại bán hàng
                    </Link>
                  }
                />
              )}
              {isShift && !admin && (
                <>
                  <div className="grid-3">
                    <Stat
                      label="Trạng thái hôm nay"
                      value={current ? "Đang trong ca" : admin ? "Sẵn sàng bán hàng" : "Chưa mở ca"}
                      detail={
                        current
                          ? "Bắt đầu " + date(current.started_at)
                          : admin
                            ? "Quản trị viên không yêu cầu mở ca"
                            : "Sẵn sàng cho một ngày mới"
                      }
                    />
                    <Stat
                      label="Doanh thu trong ca"
                      value={sales
                        .filter((o) => o.shift_id === current?.id)
                        .reduce((s, o) => s + o.total, 0)}
                      detail="Chỉ tính đơn hoàn thành"
                    />
                    <Stat
                      label="Tiền mặt dự kiến"
                      value={current ? expectedCash(current, data.orders) : 0}
                      detail="Bao gồm tiền mặt đầu ca"
                    />
                  </div>
                  <section className="panel shift-panel">
                    <div className="shift-icon">
                      <Clock size={32} />
                    </div>
                    <h2>
                      {current
                        ? "Mọi thứ đang diễn ra tốt đẹp."
                        : "Bắt đầu ca làm việc của bạn."}
                    </h2>
                    <p>
                      {current
                        ? "Khi hoàn thành ngày làm việc, kiểm đếm tiền mặt và gửi kết ca."
                        : "Chấm công và nhập số tiền mặt đầu ca trước khi bán hàng."}
                    </p>
                    <button
                      className="primary"
                      onClick={() =>
                        setModal(current ? "shift-close" : "shift-open")
                      }
                    >
                      {current
                        ? "Kết ca & chấm công ra"
                        : "Chấm công vào & mở ca"}
                      <ArrowUpRight size={17} />
                    </button>
                  </section>
                  <ShiftTable
                    data={data}
                    onApprove={(id) =>
                      mutate({ type: "approve_shift", payload: { id } })
                    }
                  />
                </>
              )}
              {isProducts && (
                <section className="panel">
                  <div className="section-toolbar">
                    <h2>
                      Danh mục sản phẩm{" "}
                      <span className="count">{data.products.length}</span>
                    </h2>
                    <label className="search compact">
                      <Search size={16} />
                      <input
                        aria-label="Lọc sản phẩm"
                        placeholder="Tên hoặc SKU…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="table-wrap">
                    <table className="products-table">
                      <thead>
                        <tr>
                          <th>Sản phẩm</th>
                          <th>SKU</th>
                          <th>Giá bán</th>
                          <th>Giá vốn</th>
                          <th>Tồn kho</th>
                          <th>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.products
                          .filter((p) =>
                            (p.name + " " + p.sku)
                              .toLowerCase()
                              .includes(search.toLowerCase()),
                          )
                          .map((p) => (
                            <tr key={p.id}>
                              <td data-label="Sản phẩm">
                                <div className="product-cell">
                                  <ProductArt product={p} small />
                                  <div>
                                    <strong>{p.name}</strong>
                                    {p.sale_type === "collaborator" && <span className="badge consignment-badge">Ký gửi · {data.members.find(member => member.id === p.collaborator_id)?.name || "Cộng tác viên"}</span>}
                                    <small>
                                      {p.variant}
                                      {!p.active ? " · Đã lưu trữ" : ""}
                                    </small>
                                  </div>
                                </div>
                              </td>
                              <td className="muted" data-label="SKU">{p.sku}</td>
                              <td className="money" data-label="Giá bán">{money(p.price)}</td>
                              <td className="money muted" data-label="Giá vốn">
                                {p.sale_type === "collaborator" ? "—" : money(p.cost || 0)}
                              </td>
                              <td data-label="Tồn kho">
                                <span
                                  className={
                                    "badge " + (p.stock <= 5 ? "warning" : "")
                                  }
                                >
                                  {p.stock}
                                </span>
                              </td>
                              <td data-label="Thao tác">
                                <div className="row-actions">
                                  <button
                                    className="text-button"
                                    onClick={() => {
                                      setEditing(p);
                                      setModal("product");
                                    }}
                                  >
                                    Sửa
                                  </button>
                                  <button
                                    className="text-button"
                                    onClick={() => {
                                      setEditing(p);
                                      setModal("stock");
                                    }}
                                  >
                                    Điều chỉnh kho
                                  </button>
                                  <button
                                    className="text-button"
                                    onClick={() => {
                                      setDialog({
                                        title: p.active ? "Lưu trữ sản phẩm" : "Khôi phục sản phẩm",
                                        message: p.active
                                          ? `Bạn có chắc chắn muốn lưu trữ sản phẩm ${p.name}?`
                                          : `Bạn có chắc chắn muốn khôi phục sản phẩm ${p.name}?`,
                                        actionLabel: p.active ? "Lưu trữ" : "Khôi phục",
                                        action: () => mutate({
                                          type: "product",
                                          payload: { ...p, active: !p.active },
                                        })
                                      });
                                    }}
                                  >
                                    {p.active ? "Lưu trữ" : "Khôi phục"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
              {path === "/admin/staff" && (
                <div className="grid-3">
                  {data.members.map((m) => {
                    const shifts = data.shifts.filter(
                      (s) => s.user_id === m.id,
                    );
                    const salesTotal = sales
                      .filter((o) => o.user_id === m.id)
                      .reduce((s, o) => s + o.total, 0);
                    const pay = payroll(
                      shifts,
                      m.hourly_rate,
                      salesTotal,
                      data.settings.bonus_percent,
                    );
                    const consignedSales = sales.filter(o => o.user_id === m.id).reduce((sum, order) => {
                      const amounts = netLineAmounts(order);
                      return sum + order.lines.reduce((lineSum, line, index) => lineSum + (line.collaborator_id ? amounts[index] : 0), 0);
                    }, 0);
                    const estimatedBonus = Math.round((salesTotal - consignedSales) * data.settings.bonus_percent / 100 + consignedSales * 0.05);
                    return (
                      <section className="panel staff-card" key={m.id}>
                        <div className="staff-card-top">
                          <span
                            className="avatar large"
                            style={{ background: m.color }}
                          >
                            {m.name.split(" ").at(-1)?.[0]}
                          </span>
                          <span className="badge">
                            {m.role === "admin" ? "Quản lý" : m.role === "collaborator" ? "Cộng tác viên" : "Nhân viên"}
                          </span>
                        </div>
                        <h2>{m.name}</h2>
                        <p className="muted">
                          {m.active ? "Đang hoạt động" : "Đã vô hiệu hóa"}
                        </p>
                        {m.role === "collaborator" ? <div className="staff-metrics"><div><span>Sản phẩm ký gửi</span><strong>{data.products.filter(p => p.collaborator_id === m.id).length}</strong></div><div><span>Phí hằng tháng</span><strong>{money(m.consignment_fee ?? 4000000)}</strong></div></div> : <><div className="staff-metrics">
                          <div>
                            <span>Giờ đã làm</span>
                            <strong>{(pay.minutes / 60).toFixed(1)}h</strong>
                          </div>
                          <div>
                            <span>Doanh số</span>
                            <strong>{money(salesTotal)}</strong>
                          </div>
                          <div>
                            <span>Lương tạm tính</span>
                            <strong>{money(pay.base + estimatedBonus)}</strong>
                          </div>
                        </div>
                        <p className="muted small-text">
                          {money(m.hourly_rate)}/giờ +{" "}
                          {data.settings.bonus_percent}% doanh số. Chưa phê
                          duyệt.
                        </p></>}
                        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                          <button
                            className="secondary full"
                            onClick={() => {
                              setEditing(m);
                              setMemberRole(m.role);
                              setModal("member");
                            }}
                          >
                            {m.role === "collaborator" ? "Thông tin cộng tác viên" : "Thông tin nhân viên"}
                            <ChevronRight size={15} />
                          </button>
                          {m.id !== data.user.id && (
                            <button
                              className="danger-button full"
                              disabled={busy}
                              onClick={() =>
                                setDialog({
                                  title: "Xóa nhân viên",
                                  message: `Bạn có chắc chắn muốn xóa ${m.name}? Hành động này không thể hoàn tác. Toàn bộ dữ liệu đăng nhập và PIN của nhân viên này sẽ bị xóa vĩnh viễn.`,
                                  actionLabel: "Xóa vĩnh viễn",
                                  action: async () => {
                                    setBusy(true);
                                    setError("");
                                    try {
                                      const res = await request("staff/delete", { id: m.id });
                                      await reload();
                                      setNotice(`Đã xóa nhân viên ${res.name ?? m.name}.`);
                                    } catch (e) {
                                      setError((e as Error).message);
                                    } finally {
                                      setBusy(false);
                                    }
                                  },
                                })
                              }
                            >
                              <Trash2 size={15} />
                              Xóa nhân viên
                            </button>
                          )}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
              {path === "/finance" && (
                <>
                  <div className="grid-3">
                    <Stat
                      label="Tổng doanh thu đã ghi nhận"
                      value={sales.reduce((s, o) => s + o.total, 0)}
                      detail="Đơn hàng hoàn thành"
                    />
                    <Stat
                      label="Chi phí vận hành"
                      value={data.expenses.reduce((s, e) => s + e.amount, 0)}
                      detail="Các khoản chi đã ghi nhận"
                    />
                    <Stat
                      label="Ca chờ duyệt"
                      value={data.shifts.filter((s) => s.status === "submitted").length}
                      detail="Đối soát tiền mặt"
                      formatOptions={{ style: "decimal" }}
                    />
                  </div>
                  <ShiftTable
                    data={data}
                    onApprove={(id) =>
                      mutate({ type: "approve_shift", payload: { id } })
                    }
                  />
                  <section className="panel">
                    <div className="section-toolbar">
                      <h2>Chi phí vận hành</h2>
                    </div>
                    {data.expenses.length ? (
                      <div className="table-wrap">
                        <table className="expenses-table">
                          <thead>
                            <tr>
                              <th>Nội dung</th>
                              <th>Danh mục</th>
                              <th>Thời gian</th>
                              <th className="right">Số tiền</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.expenses.map((e) => (
                              <tr key={e.id}>
                                <td data-label="Nội dung">{e.note}</td>
                                <td data-label="Danh mục">{e.category}</td>
                                <td data-label="Thời gian">{date(e.created_at)}</td>
                                <td className="right money" data-label="Số tiền">
                                  {money(e.amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <Empty
                        title="Chưa có khoản chi"
                        detail="Ghi nhận tiền thuê, điện nước và các chi phí vận hành."
                        action={
                          <button
                            className="secondary"
                            onClick={() => setModal("expense")}
                          >
                            Ghi khoản chi đầu tiên
                          </button>
                        }
                      />
                    )}
                  </section>
                </>
              )}
              {path === "/reports" && <Reports data={data} />}
              {path === "/collaborator/reports" && <CollaboratorReports />}
              {(path === "/collaborator" || path === "/admin/consignment") && <ConsignmentPanel user={data.user} collaborators={data.members.filter(m => m.role === "collaborator")} />}
              {path === "/admin/reconciliation" && <ReconciliationPanel />}
              {admin && path.startsWith("/admin") && (
                <OperationsPanel
                  data={data}
                  path={path}
                  onSave={mutate}
                  onReload={reload}
                  onViewOrder={setReceipt}
                />
              )}
              {path === "/admin/settings" && (
                <SettingsForm
                  data={data}
                  busy={busy}
                  onSave={(payload) => mutate({ type: "settings", payload })}
                />
              )}
              {path === "/profile" && (
                <section className="profile-panel-refined">
                  <div className="profile-header-card">
                    <div
                      className="profile-header-avatar"
                      style={{ background: data.user.color }}
                    >
                      {data.user.name.split(" ").at(-1)?.[0]}
                    </div>
                    <div className="profile-header-info">
                      <h2>{data.user.name}</h2>
                      <div>
                        <span className="badge">
                          {admin ? "Quản lý hệ thống" : data.user.role === "collaborator" ? "Cộng tác viên ký gửi" : "Nhân viên bán hàng"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="profile-info-grid">
                    <Field label="Tên hiển thị">
                      <input defaultValue={data.user.name} readOnly disabled />
                    </Field>
                    <Field label={data.user.role === "collaborator" ? "Mã hồ sơ" : "Mã số nhân viên"}>
                      <input defaultValue={data.user.id.split("-")[0]} readOnly disabled />
                    </Field>
                  </div>

                  {/* Notification permission card */}
                  {notifPerm !== "unsupported" && (
                    <div className="notif-profile-card">
                      <div className="notif-profile-icon">
                        {notifPerm === "granted" ? (
                          <Bell size={22} style={{ color: "var(--success)" }} />
                        ) : notifPerm === "denied" ? (
                          <BellOff size={22} style={{ color: "var(--danger)" }} />
                        ) : (
                          <Bell size={22} style={{ color: "var(--accent)" }} />
                        )}
                      </div>
                      <div className="notif-profile-body">
                        <strong>
                          {notifPerm === "granted"
                            ? pushRegistered ? "Thiết bị đã đăng ký thông báo" : "Đã cấp quyền · cần đăng ký thiết bị"
                            : notifPerm === "denied"
                              ? "Thông báo bị chặn"
                              : "Bật thông báo"}
                        </strong>
                        <p>
                          {notifPerm === "granted"
                            ? !pushRegistered ? "Quyền trình duyệt đã bật nhưng thiết bị chưa được server xác nhận. Bấm thử lại để đăng ký." : data.user.role === "collaborator" ? "Bạn sẽ nhận thông báo khi sản phẩm ký gửi của mình được bán." : "Bạn sẽ nhận thông báo cho mỗi giao dịch quan trọng."
                            : notifPerm === "denied"
                              ? "Hãy vào Cài đặt trình duyệt → Quyền để bật lại."
                              : data.user.role === "collaborator" ? "Nhận thông báo khi sản phẩm ký gửi của mình được bán." : "Nhận thông báo tức thì cho mỗi đơn hàng, ca làm và đồng bộ dữ liệu."}
                        </p>
                      </div>
                      {!pushRegistered && notifPerm !== "denied" && (
                        <button
                          className="primary"
                          style={{ flexShrink: 0 }}
                          onClick={handleRequestNotif}
                        >
                          {notifPerm==='granted'?'Thử lại':'Bật'}
                        </button>
                      )}
                    </div>
                  )}

                  <div className="profile-actions-row">
                    <button className="secondary" onClick={() => setModal("change-pin")}>
                      Đổi mã PIN
                    </button>
                    <button className="danger-button" onClick={switchProfile}>
                      <LogOut size={16} style={{ marginRight: 6 }} /> Đăng xuất
                    </button>
                  </div>
                </section>
              )}
              {!titles[path] && (
                <Empty
                  title="Trang không tồn tại"
                  detail="Chọn một mục trong thanh điều hướng để tiếp tục."
                />
              )}
            </>
          )}
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          <Check size={17} />
          {notice}
        </div>
      )}
      {receipt && (
        <Modal title="Chi tiết đơn hàng" close={() => setReceipt(null)} wide scrollable className="order-detail-modal" footer={
          <div className="order-detail-actions">
            <div className="order-detail-main-actions">
              <button type="button" className="secondary" onClick={() => setReceipt(null)}>Đóng</button>
              <button type="button" className="primary order-print-btn" onClick={() => window.print()}>
                <Printer size={16} /><span>In bill</span>
              </button>
            </div>
            {receipt.status === "completed" && !receipt.sync &&
              (admin || (!collaborator && data.settings.allow_staff_cancel)) && (
                <button type="button" className="order-cancel-action" disabled={busy} onClick={() => {
                  setReceipt(null); setCancelingOrder(receipt);
                }}><XCircle size={16} /><span>Hủy đơn</span></button>
              )}
          </div>
        }>
          <div className={"order-details" + (receipt.status === "cancelled" ? " is-cancelled" : "")}>
            <div className="order-details-header">
              <div className="order-details-meta">
                <div className="order-details-id">
                  <span className="order-number-mono">{receipt.number}</span>
                  <span
                    className={
                      "badge " +
                      (receipt.status === "cancelled" || receipt.sync === "attention" ? "danger" : receipt.sync ? "warning" : "success")
                    }
                  >
                    {receipt.status === "cancelled" ? "Đã hủy" : receipt.sync === "attention" ? "Cần xử lý" : receipt.sync ? "Chờ đồng bộ" : "Hoàn thành"}
                  </span>
                </div>
                <p className="order-details-time">{date(receipt.created_at)}</p>
              </div>
              <div className="order-details-hero-total">
                <span>{receipt.scope==='collaborator'?'Thực thu hàng ký gửi của bạn':'Tổng đơn'}</span>
                <strong className="money">{money(receipt.total)}</strong>
              </div>
            </div>

            {receipt.sync && (
              <div className="order-callout warning" role="status">
                <AlertCircle size={15} />
                <span>{receipt.sync === "attention" ? receipt.error || "Đơn chưa được máy chủ chấp nhận. Mở danh sách đồng bộ để xử lý." : "Đã lưu trên thiết bị, chờ máy chủ xác nhận"}</span>
              </div>
            )}
            {receipt.status === "cancelled" && (
              <div className="order-callout danger" role="status">
                <XCircle size={15} />
                <span>Đã hủy{receipt.reason ? `: ${receipt.reason}` : ""}</span>
              </div>
            )}

            <div className="order-detail-section">
              <div className="order-detail-section-label">
                <span>Sản phẩm</span>
                <span>{receipt.lines.reduce((s, l) => s + l.quantity, 0)} sản phẩm</span>
              </div>
              <div className="order-detail-group order-items-group custom-scroll">
                {receipt.lines.map((l) => (
                  <div className="order-item-row" key={l.product_id}>
                    <div className="order-item-info">
                      <strong>{l.name}</strong>
                      {l.collaborator_id && <span className="product-consignment-label">Ký gửi</span>}
                      <small>
                        {l.variant ? `${l.variant} — ` : ""}
                        {l.quantity} × {money(l.price)}
                      </small>
                    </div>
                    <div className="order-item-price money">
                      {money(l.net_total ?? l.price * l.quantity)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="order-detail-section">
              <div className="order-detail-section-label">
                <span>{receipt.scope==='collaborator'?'Thanh toán phân bổ cho hàng của bạn':'Thanh toán'}</span>
                {admin && (
                  <button
                    type="button"
                    className="order-pill-btn"
                    disabled={busy}
                    onClick={() => {
                      setEditCash(receipt.cash.toString());
                      setEditTransfer(receipt.transfer.toString());
                      setEditCard(receipt.card.toString());
                      setPaymentEditError("");
                      setEditPayment(receipt);
                    }}
                  >
                    <Pencil size={12} />
                    <span>Sửa thanh toán</span>
                  </button>
                )}
              </div>

              <div className="order-detail-group">
                {receipt.discount > 0 && (
                  <>
                    <div className="order-kv-row">
                      <span className="order-kv-key">Tạm tính</span>
                      <strong className="order-kv-val money">{money(receipt.total + receipt.discount)}</strong>
                    </div>
                    <div className="order-kv-row">
                      <span className="order-kv-key">Giảm giá</span>
                      <strong className="order-kv-val money is-discount">-{money(receipt.discount)}</strong>
                    </div>
                  </>
                )}
                {receipt.cash > 0 && (
                  <div className="order-kv-row is-payment">
                    <span className="order-kv-key"><Banknote size={16} />Tiền mặt</span>
                    <strong className="order-kv-val money">{money(receipt.cash)}</strong>
                  </div>
                )}
                {receipt.transfer > 0 && (
                  <div className="order-kv-row is-payment">
                    <span className="order-kv-key"><QrCode size={16} />Chuyển khoản</span>
                    <strong className="order-kv-val money">{money(receipt.transfer)}</strong>
                  </div>
                )}
                {receipt.card > 0 && (
                  <div className="order-kv-row is-payment">
                    <span className="order-kv-key"><CreditCard size={16} />Quẹt thẻ</span>
                    <strong className="order-kv-val money">{money(receipt.card)}</strong>
                  </div>
                )}
                {receipt.cash + receipt.transfer + receipt.card === 0 && (
                  <div className="order-kv-row is-payment">
                    <span className="order-kv-key">{paymentNames[receipt.payment_method]}</span>
                    <strong className="order-kv-val money">{money(0)}</strong>
                  </div>
                )}
              </div>
            </div>

            <div className="order-detail-section order-detail-context">
              <div className="order-detail-section-label"><span>Thông tin đơn</span></div>
              <div className="order-detail-group">
                <div className="order-kv-row">
                  <span className="order-kv-key">Người bán</span>
                  {admin ? (
                    <div className="order-inline-select-wrap">
                      <select
                        aria-label="Người bán"
                        className="order-inline-select"
                        value={receipt.user_id}
                        disabled={busy || !!receipt.sync}
                        onChange={async (e) => {
                          const newUserId = e.target.value;
                          const ok = await mutate({
                            type: "order_assign",
                            payload: { id: receipt.id, user_id: newUserId },
                          });
                          if (ok) {
                            setReceipt((prev) => prev ? { ...prev, user_id: newUserId } : prev);
                          }
                        }}
                      >
                        {data.members.map((member) => (
                          <option key={member.id} value={member.id}>{member.name}</option>
                        ))}
                      </select>
                      <ChevronDown size={14} className="order-inline-chevron" />
                    </div>
                  ) : (
                    <span className="order-kv-val">
                      <UserCircle size={14} />
                      {receipt.seller_name || data.members.find((member) => member.id === receipt.user_id)?.name || "N/A"}
                    </span>
                  )}
                </div>
                {receipt.note && (
                  <div className="order-kv-row is-note">
                    <span className="order-kv-key">Ghi chú</span>
                    <span className="order-kv-note">{receipt.note}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Printable receipt (hidden on screen) */}
          <div className="receipt" id="receipt">
            <div className="receipt-header">
              <h2>{data.settings.name}</h2>
              <p>{data.settings.address}</p>
              <p>{data.settings.phone}</p>
            </div>
            <div className="receipt-divider" />
            <div className="receipt-meta">
              <h3>{receipt.number}</h3>
              {receipt.sync && <p className="sync-warn">ĐÃ LƯU TRÊN THIẾT BỊ · CHỜ MÁY CHỦ XÁC NHẬN</p>}
              <p>{date(receipt.created_at)}</p>
              {receipt.status === "cancelled" && <p className="cancel-warn">ĐÃ HỦY · {receipt.reason}</p>}
            </div>
            {receipt.lines.map((l) => (
              <div className="receipt-line" key={l.product_id}>
                <span>
                  {l.name}
                  <small>
                    {l.variant} · x{l.quantity}
                  </small>
                </span>
                <strong>{money(l.price * l.quantity)}</strong>
              </div>
            ))}
            <div className="receipt-divider" />
            {receipt.discount > 0 && (
              <div className="summary-row">
                <span>Giảm giá</span>
                <span>-{money(receipt.discount)}</span>
              </div>
            )}
            <div className="total-row">
              <strong>Tổng cộng</strong>
              <strong>{money(receipt.total)}</strong>
            </div>
            <div className="summary-row">
              <span>Nhân viên</span>
              <span>{receipt.seller_name || data.members.find(m => m.id === receipt.user_id)?.name || "N/A"}</span>
            </div>
            <div className="summary-row">
              <span>Phương thức thanh toán</span>
              <span>{paymentNames[receipt.payment_method]}</span>
            </div>
            {receipt.cash > 0 && (
              <div className="summary-row">
                <span>Tiền mặt</span>
                <span>{money(receipt.cash)}</span>
              </div>
            )}
            {receipt.transfer > 0 && (
              <div className="summary-row">
                <span>Chuyển khoản</span>
                <span>{money(receipt.transfer)}</span>
              </div>
            )}
            {receipt.card > 0 && (
              <div className="summary-row">
                <span>Quẹt thẻ</span>
                <span>{money(receipt.card)}</span>
              </div>
            )}
            {receipt.note && (
              <div className="summary-row">
                <span>Ghi chú:</span>
                <span>{receipt.note}</span>
              </div>
            )}
            <div className="receipt-divider" />
            <p className="receipt-footer">{data.settings.receipt_footer}</p>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}

      {editingCartPrice && (
        <Modal
          title="Sửa đơn giá"
          close={() => setEditingCartPrice(null)}
        >
          <form
            className="stack-form"
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Number(editingCartPrice.value);
              if (editingCartPrice.value !== "" && Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 1000000000) {
                setCustomPrices((old) => {
                  const next = { ...old };
                  if (parsed === editingCartPrice.product.price) {
                    delete next[editingCartPrice.product.id];
                  } else {
                    next[editingCartPrice.product.id] = parsed;
                  }
                  return next;
                });
                setEditingCartPrice(null);
              }
            }}
          >
            <div className="edit-price-context">
              <strong>{editingCartPrice.product.name}</strong>
              <span>Giá gốc {money(editingCartPrice.product.price)}</span>
            </div>
            <div className="field">
              <label htmlFor="pos-unit-price">Đơn giá mới (₫)</label>
              <SmartMoneyInput
                id="pos-unit-price"
                type="number"
                min="0"
                max="1000000000"
                step="1"
                required
                autoFocus
                value={editingCartPrice.value}
                onFocus={(event) => event.currentTarget.select()}
                onValueChange={(val) =>
                  setEditingCartPrice((prev) =>
                    prev ? { ...prev, value: val } : prev,
                  )
                }
              />
            </div>
            <div className="modal-actions">
              <button type="submit" className="primary edit-price-submit">
                <Check size={16} />
                <span>Áp dụng</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editPayment && (
        <Modal
          title="Sửa thanh toán đơn hàng"
          close={() => {
            setEditPayment(null);
            setPaymentEditError("");
          }}
        >
          <div className="stack-form">
            <div className="order-detail-group">
              <div className="order-kv-row">
                <span className="order-kv-key">Mã đơn</span>
                <strong className="order-kv-val order-number-mono">
                  {editPayment.number}
                </strong>
              </div>
              <div className="order-kv-row">
                <span className="order-kv-key">Tổng cần khớp</span>
                <strong className="order-kv-val money" style={{ color: "var(--accent-bright)" }}>
                  {money(editPayment.total)}
                </strong>
              </div>
            </div>
            <Field label="Tiền mặt (₫)">
              <SmartMoneyInput
                type="number"
                min="0"
                value={editCash}
                onValueChange={(v) => {
                  setEditCash(v);
                  setPaymentEditError("");
                }}
              />
            </Field>
            <Field label="Chuyển khoản (₫)">
              <SmartMoneyInput
                type="number"
                min="0"
                value={editTransfer}
                onValueChange={(v) => {
                  setEditTransfer(v);
                  setPaymentEditError("");
                }}
              />
            </Field>
            <Field label="Quẹt thẻ (₫)">
              <SmartMoneyInput
                type="number"
                min="0"
                value={editCard}
                onValueChange={(v) => {
                  setEditCard(v);
                  setPaymentEditError("");
                }}
              />
            </Field>
            {paymentEditError && (
              <p className="form-error" role="alert">
                {paymentEditError}
              </p>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setEditPayment(null);
                  setPaymentEditError("");
                }}
              >
                Hủy
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy}
                data-state={busy ? "loading" : undefined}
                onClick={async () => {
                  const c = parseInt(editCash) || 0;
                  const t = parseInt(editTransfer) || 0;
                  const cd = parseInt(editCard) || 0;
                  if (c + t + cd !== editPayment.total) {
                    setPaymentEditError(
                      `Tổng nhập (${money(c + t + cd)}) chưa khớp tổng đơn (${money(editPayment.total)}).`,
                    );
                    return;
                  }
                  const ok = await mutate({
                    type: "edit_order_payment",
                    payload: {
                      id: editPayment.id,
                      cash: c,
                      transfer: t,
                      card: cd,
                    },
                  });
                  if (ok) {
                    setEditPayment(null);
                    setPaymentEditError("");
                    setReceipt((prev) =>
                      prev ? { ...prev, cash: c, transfer: t, card: cd } : prev,
                    );
                  }
                }}
              >
                <Check size={16} />
                <span>Lưu thay đổi</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {cancelingOrder && (
        <Modal
          title="Hủy đơn hàng"
          close={() => setCancelingOrder(null)}
        >
          <form
            className="stack-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              const reason = formData.get("reason") as string;
              if (!reason.trim()) return;
              if (
                await mutate({
                  type: "cancel",
                  payload: { id: cancelingOrder.id, reason },
                })
              ) {
                setCancelingOrder(null);
              }
            }}
          >
            <p style={{ lineHeight: 1.5 }}>
              Bạn đang hủy đơn hàng <strong>{cancelingOrder.number}</strong>.<br />
              Thao tác này sẽ hoàn lại số lượng tồn kho và gạch bỏ doanh thu.
            </p>
            <div className="form-group">
              <label>Lý do hủy đơn (bắt buộc)</label>
              <input name="reason" required autoFocus placeholder="VD: Khách đổi ý, Nhập sai món..." />
            </div>
            <div className="modal-actions">
              <button className="secondary" type="button" onClick={() => setCancelingOrder(null)}>
                Quay lại
              </button>
              <button className="danger-button" type="submit" disabled={busy}>
                Xác nhận Hủy đơn
              </button>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </form>
        </Modal>
      )}
      {modal && modal !== "queue" && modal !== "qr" && (
        <Modal
          title={
            {
              product: editing ? "Chỉnh sửa sản phẩm" : "Thêm sản phẩm",
              stock: "Điều chỉnh tồn kho",
              expense: "Ghi nhận chi phí",
              member: editing ? "Thông tin hồ sơ" : "Thêm thành viên",
              "shift-open": "Bắt đầu ca làm",
              "shift-close": "Kết ca & đối soát",
              "change-pin": "Đổi mã PIN",
            }[modal]
          }
          close={() => {
            setModal(null);
            setError("");
          }}
        >
          <form onSubmit={submitForm} className="stack-form">
            {modal === "change-pin" && (
              <>
                <Field label="Mã PIN hiện tại">
                  <input name="old_pin" type="password" required pattern="[0-9]{4,6}" placeholder="Nhập PIN cũ" />
                </Field>
                <Field label="Mã PIN mới (4-6 số)">
                  <input name="new_pin" type="password" required pattern="[0-9]{4,6}" placeholder="Nhập PIN mới" />
                </Field>
              </>
            )}
            {modal === "product" && (
              <ProductFields product={editing as Product | null} collaborators={data.members.filter((m) => m.role === "collaborator")} />
            )}{" "}
            {modal === "stock" && (
              <>
                <p>
                  {(editing as Product)?.name} · Còn{" "}
                  {(editing as Product)?.stock}
                </p>
                <Field label="Thay đổi số lượng (âm để giảm)">
                  <input name="quantity" type="number" required step="1" />
                </Field>
                <Field label="Lý do">
                  <input name="reason" required maxLength={200} />
                </Field>
              </>
            )}
            {modal === "expense" && (
              <>
                <Field label="Nguồn tiền chi">
                  <select name="payment_method" required defaultValue="">
                    <option value="" disabled>Chọn nguồn tiền</option>
                    <option value="cash">Tiền mặt</option>
                    <option value="bank_transfer">Chuyển khoản</option>
                    <option value="card">Thẻ</option>
                  </select>
                </Field>
                <div className="form-grid">
                  <Field label="Số tiền (₫)">
                    <SmartMoneyInput name="amount" type="number" min="1" required />
                  </Field>
                  <Field label="Danh mục">
                    <select name="category">
                      {[
                        "Mặt bằng",
                        "Điện nước",
                        "Vận chuyển",
                        "Vật tư",
                        "Khác",
                      ].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Nội dung">
                  <input name="note" required maxLength={200} />
                </Field>
              </>
            )}
            {modal === "member" && (
              <>
                <Field label="Tên hiển thị">
                  <input
                    name="name"
                    required
                    defaultValue={(editing as Member)?.name}
                  />
                </Field>
                <div className="form-grid">
                  <Field label="Vai trò">
                    <select
                      name="role"
                      value={memberRole}
                      onChange={event => setMemberRole(event.target.value as Member["role"])}
                    >
                      <option value="staff">Nhân viên</option>
                      <option value="collaborator">Cộng tác viên ký gửi</option>
                      <option value="admin">Quản lý</option>
                    </select>
                  </Field>
                  {memberRole === "collaborator" ? <input type="hidden" name="hourly_rate" value="0" /> : <Field label="Lương theo giờ (₫)">
                    <SmartMoneyInput
                      name="hourly_rate"
                      type="number"
                      min="0"
                      required
                      defaultValue={(editing as Member)?.hourly_rate ?? 25000}
                    />
                  </Field>}
                </div>
                {!editing && (
                  <>
                    <Field label="Mã PIN (4 đến 6 số)">
                      <input
                        name="pin"
                        type="password"
                        inputMode="numeric"
                        pattern="[0-9]{4,6}"
                        autoComplete="new-password"
                        required={!isDemo()}
                      />
                    </Field>
                  </>
                )}
              </>
            )}
            {modal === "shift-open" && (
              <>
                <p className="form-hint">
                  Thời gian chấm công sẽ được ghi nhận khi bắt đầu ca.
                </p>
                <Field label="Tiền mặt đầu ca (₫)">
                  <SmartMoneyInput
                    name="opening_cash"
                    type="number"
                    min="0"
                    required
                    defaultValue="0"
                  />
                </Field>
              </>
            )}
            {modal === "shift-close" && (
              <>
                <div className="summary-row">
                  <span>Tiền mặt dự kiến</span>
                  <strong>
                    {money(current ? expectedCash(current, data.orders) : 0)}
                  </strong>
                </div>
                <Field label="Tiền mặt kiểm đếm thực tế (₫)">
                  <SmartMoneyInput name="actual_cash" type="number" min="0" required />
                </Field>
                <Field label="Ghi chú đối soát">
                  <textarea
                    name="note"
                    placeholder="Bắt buộc nếu có chênh lệch"
                  />
                </Field>
                {queue.length > 0 && (
                  <p className="form-error">
                    Đồng bộ hết đơn hàng trước khi kết ca.
                  </p>
                )}
              </>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="primary full"
              disabled={busy || (modal === "shift-close" && queue.length > 0)}
            >
              {busy ? "Đang lưu…" : "Lưu & hoàn tất"}
              <Check size={17} />
            </button>
          </form>
        </Modal>
      )}
      {modal === "queue" && (
        <Modal title="Trạng thái đồng bộ" close={() => setModal(null)}>
          {queue.length ? (
            queue
              .filter((q) => q.actor_id === data.user.id)
              .map((q) => (
                <div key={q.id} className="queue-item">
                  <strong>
                    {money(
                      q.payload.cash + q.payload.transfer + q.payload.card,
                    )}
                  </strong>
                  <p>{q.error || "Đã lưu trên thiết bị, chờ kết nối."}</p>
                  <button
                    className="secondary"
                    onClick={async () => {
                      await retryPending(q.id);
                      await syncQueue(data);
                      await reload();
                    }}
                  >
                    <RefreshCw size={15} />
                    Thử lại
                  </button>
                </div>
              ))
          ) : (
            <Empty
              title="Tất cả dữ liệu an toàn"
              detail="Tất cả giao dịch đã được đồng bộ với máy chủ."
            />
          )}
        </Modal>
      )}
      {dialog && (
        <Modal title={dialog.title} close={() => setDialog(null)}>
          <p style={{ marginTop: 0 }}>{dialog.message}</p>
          <div className="modal-actions">
            <button className="secondary" onClick={() => setDialog(null)}>
              Hủy
            </button>
            <button className="primary" style={{ background: "var(--danger)", borderColor: "var(--danger)", color: "white" }} onClick={() => {
              dialog.action();
              setDialog(null);
            }}>
              {dialog.actionLabel}
            </button>
          </div>
        </Modal>
      )}

      {modal === "qr" && (
        <Modal title="Thanh toán chuyển khoản" close={() => setModal(null)} scrollable className="transfer-modal" footer={
          <button type="button" className="primary" onClick={() => setModal(null)}>Đã nhận được tiền</button>
        }>
          <div className="transfer-content">
            <img
              src="/momo-insideout.jpg"
              alt="Mã chuyển khoản MoMo Inside Out, người nhận DOAN TRONG LUC"
              width={981}
              height={1410}
              className="transfer-image"
            />
            <p>Vui lòng kiểm tra kỹ giao dịch trước khi xác nhận đơn hàng.</p>
          </div>
        </Modal>
      )}

      {!receipt && lines.length > 0 && (
        <style dangerouslySetInnerHTML={{
          __html: `
          @media screen {
            #pre-bill { display: none !important; }
          }
          @media print {
            #pre-bill { display: block !important; }
            #receipt { display: none !important; }
          }
        `}} />
      )}
      {!receipt && lines.length > 0 && (
        <div className="receipt" id="pre-bill">
          <div className="receipt-header">
            <h2>{data?.settings.name}</h2>
            <p>{data?.settings.address}</p>
            <p>{data?.settings.phone}</p>
          </div>
          <div className="receipt-divider" />
          <div className="receipt-meta">
            <h3>PHIẾU TẠM TÍNH</h3>
            <p>{date(new Date().toISOString())}</p>
          </div>
          {lines.map((l) => (
            <div className="receipt-line" key={l.product.id}>
              <span>
                {l.product.name}
                <small>
                  {l.product.variant} · x{l.quantity}
                </small>
              </span>
              <strong>{money(l.product.price * l.quantity)}</strong>
            </div>
          ))}
          <hr />
          {discountVal > 0 && (
            <div className="summary-row">
              <span>Giảm giá</span>
              <span>-{money(discountVal)}</span>
            </div>
          )}
          <div className="total-row">
            <strong>Tổng cộng</strong>
            <strong>{money(total)}</strong>
          </div>
          <div className="summary-row">
            <span>Thanh toán dự kiến</span>
            <span>{method === "cash" ? "Tiền mặt" : method === "card" ? "Quẹt thẻ" : "Chuyển khoản"}</span>
          </div>
          {note && (
            <div className="summary-row">
              <span>Ghi chú:</span>
              <span>{note}</span>
            </div>
          )}
          <hr />
          <p>Phiếu tạm tính chưa phải là hóa đơn chính thức.</p>
        </div>
      )}
    </div>
  );
}


function download(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
function SettingsForm({
  data,
  busy,
  onSave,
}: {
  data: Snapshot;
  busy: boolean;
  onSave: (p: Record<string, unknown>) => void;
}) {
  return (
    <div className="grid-layout">
      <form
        className="panel settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          onSave({
            name: f.get("name"),
            address: f.get("address"),
            phone: f.get("phone"),
            receipt_footer: f.get("receipt_footer"),
            bonus_percent: Number(f.get("bonus_percent")),
            theme: f.get("theme"),
            allow_staff_cancel: f.get("allow_staff_cancel") === "on",
          });
        }}
      >
        <h2>Thông tin cửa hàng</h2>
        <p className="muted">Hiển thị trên không gian làm việc và hóa đơn.</p>
        <Field label="Tên cửa hàng">
          <input name="name" defaultValue={data.settings.name} required />
        </Field>
        <Field label="Địa chỉ">
          <input name="address" defaultValue={data.settings.address} />
        </Field>
        <Field label="Số điện thoại">
          <input name="phone" defaultValue={data.settings.phone} />
        </Field>
        <Field label="Lời nhắn trên hóa đơn">
          <textarea
            name="receipt_footer"
            defaultValue={data.settings.receipt_footer}
          />
        </Field>
        <hr />
        <h2>Vận hành & bảo mật</h2>
        <div className="form-grid">
          <Field label="Thưởng doanh số (%)">
            <input
              name="bonus_percent"
              type="number"
              min="0"
              max="100"
              step="0.1"
              defaultValue={data.settings.bonus_percent}
            />
          </Field>
        </div>
        <Field label="Giao diện mặc định">
          <select name="theme" defaultValue={data.settings.theme}>
            <option value="dark">Tối</option>
            <option value="light">Sáng</option>
          </select>
        </Field>
        <label className="checkbox-label">
          <input
            name="allow_staff_cancel"
            type="checkbox"
            defaultChecked={data.settings.allow_staff_cancel}
          />
          Cho phép nhân viên tự hủy đơn kèm lý do
        </label>
        <button
          className="primary"
          disabled={busy}
          data-state={busy ? "loading" : undefined}
        >
          {busy ? "Đang lưu…" : "Lưu cài đặt"}
        </button>
      </form>
      <div>
        <section className="panel settings-aside">
          <Download size={24} />
          <h2>Xuất dữ liệu</h2>
          <p>
            Bản xuất JSON chứa dữ liệu hiện có trong không gian này. Đây không
            thay thế bản sao lưu cơ sở dữ liệu.
          </p>
          <button
            className="secondary"
            onClick={() =>
              download(
                "insideout-export-" +
                new Date().toISOString().slice(0, 10) +
                ".json",
                data,
              )
            }
          >
            Tải bản xuất
            <Download size={16} />
          </button>
        </section>
        <section className="panel settings-aside">
          <ShieldCheck size={24} />
          <h2>Nhật ký thao tác</h2>
          {data.audit.slice(0, 8).map((a) => (
            <div className="list-row small-text" style={{ color: "var(--muted)" }} key={a.id}>
              <strong>{a.action}</strong>
              <span>{date(a.created_at)}</span>
            </div>
          ))}
          {!data.audit.length && <p>Chưa có thao tác được ghi nhận.</p>}
        </section>
      </div>
    </div>
  );
}

function PinPad({ pin, setPin, busy, onConfirm }: { pin: string, setPin: (p: string) => void, busy: boolean, onConfirm?: () => void }) {
  return (
    <div className="pin-area" style={{ padding: 0 }}>
      <div className="pin-dots" aria-label={pin.length + " số đã nhập"} style={{ marginBottom: 16 }}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={i < pin.length ? "filled" : ""} />
        ))}
      </div>
      <input
        className="sr-only"
        name="pin"
        aria-label="Mã PIN"
        inputMode="numeric"
        type="password"
        value={pin}
        autoFocus
        onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && pin.length >= 4 && onConfirm && !busy) {
            e.preventDefault();
            onConfirm();
          }
        }}
      />
      <div className="pin-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "←", "0", "✓"].map((key) => (
          <button
            type={key === "✓" && !onConfirm ? "submit" : "button"}
            key={key}
            disabled={busy}
            aria-label={key === "←" ? "Xóa số" : key === "✓" ? "Xác nhận PIN" : key}
            onClick={() => {
              if (key === "←") setPin(pin.slice(0, -1));
              else if (key === "✓") {
                if (onConfirm && pin.length >= 4) onConfirm();
              } else if (pin.length < 6) setPin(pin + key);
            }}
          >
            {key}
          </button>
        ))}
      </div>
    </div>
  );
}

function Login({ onSuccess }: { onSuccess: () => void }) {
  const [list, setList] = useState<Member[]>([]);
  const [selected, setSelected] = useState<Member | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [regName, setRegName] = useState("");

  const loadProfiles = () => {
    setLoadingProfiles(true);
    profiles()
      .then(setList)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoadingProfiles(false));
  };

  useEffect(() => {
    let mounted = true;
    Promise.resolve().then(() => {
      if (mounted) loadProfiles();
    });
    return () => {
      mounted = false;
    };
  }, []);
  async function enterPin(value: string) {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      if (isDemo()) await demoLogin(selected.id);
      else {
        await request("auth/pin", { id: selected.id, pin: value });
      }
      snapshot().then(s => {
        if (!isDemo() && getPermission() === "granted") void ensurePushSubscription(s.shop_id).catch(console.error);
      }).catch(console.error); // Prefetch state in background
      onSuccess();
    } catch (e) {
      setError((e as Error).message);
      setPin("");
    } finally {
      setBusy(false);
    }
  }

  async function registerAccount() {
    if (!regName.trim() || pin.length < 4) return;
    setBusy(true);
    setError("");
    try {
      await request("auth/register", { name: regName, pin });
      setMode("login");
      setRegName("");
      setPin("");
      loadProfiles();
    } catch (e) {
      setError((e as Error).message);
      setPin("");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <Link href="/login" className="brand">
        <div className="brand-symbol">InsideOut</div>
        <div>
          <span>v1.0.2</span>
        </div>
      </Link>
      <section
        className={
          "login-content profiles-content"
        }
      >
        <div className="eyebrow">MỘT KHÔNG GIAN. CÙNG NHAU VẬN HÀNH.</div>
        <h1>
          {selected
            ? "Chào " + selected.name.split(" ").at(-1) + "."
            : "Ai đang làm việc?"}
        </h1>
        <p>
          {selected
            ? "Nhập mã PIN để đăng nhập."
            : "Chọn hồ sơ được lưu trong cửa hàng rồi nhập PIN."}
        </p>
        {mode === "register" ? (
          <div className="pin-area">
            <Field label="Tên hiển thị">
              <input
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                disabled={busy}
                placeholder="Nhập tên của bạn"
                maxLength={50}
                style={{ marginBottom: "16px" }}
              />
            </Field>
            <p>Tạo mã PIN (4-6 số)</p>
            <PinPad pin={pin} setPin={setPin} busy={busy || !regName.trim()} onConfirm={registerAccount} />
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="text-button"
              onClick={() => {
                setMode("login");
                setPin("");
                setError("");
              }}
            >
              <ArrowLeft size={15} />
              Quay lại đăng nhập
            </button>
          </div>
        ) : selected ? (
          <div className="pin-area">

            <PinPad pin={pin} setPin={setPin} busy={busy} onConfirm={() => enterPin(pin)} />
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="text-button"
              onClick={() => {
                setSelected(null);
                setPin("");
                setError("");
              }}
            >
              <ArrowLeft size={15} />
              Chọn hồ sơ khác
            </button>
          </div>
        ) : (
          <>
            {loadingProfiles ? (
              <div className="skeleton" aria-label="Đang tải hồ sơ" />
            ) : (
              <div className="profile-grid">
                {list.filter((m) => m.active).map((m) => (
                  <button
                    className="profile-card"
                    key={m.id}
                    onClick={() => setSelected(m)}
                  >
                    <div style={{ background: m.color }}>
                      <span>{m.name.split(" ").at(-1)?.[0]}</span>
                      <LockKeyhole size={17} />
                    </div>
                    <strong>{m.name}</strong>
                    <small>
                      {m.role === "admin" ? "Quản lý" : m.role === "collaborator" ? "Cộng tác viên" : "Nhân viên"}
                    </small>
                  </button>
                ))}
              </div>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {!loadingProfiles && !error && list.length === 0 && (
              <p className="form-hint">Cửa hàng chưa có hồ sơ hoạt động.</p>
            )}
            {!loadingProfiles && (
              <button
                className="text-button"
                style={{ marginTop: 24, justifyContent: "center", width: "100%" }}
                onClick={() => {
                  setMode("register");
                  setPin("");
                  setError("");
                }}
              >
                <Plus size={15} />
                Đăng ký tài khoản nhân viên
              </button>
            )}
          </>
        )}
      </section>
      <footer>inside out · Những điều tốt đẹp bắt đầu từ bên trong.</footer>
    </main>
  );
}

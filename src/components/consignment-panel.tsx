"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Bell, Package, ReceiptText } from "lucide-react";
import Link from "next/link";
import { consignmentAction, consignmentState, saveConsignmentProduct, adjustConsignmentStock, uploadConsignmentPhoto } from "@/lib/client";
import { money, date } from "@/lib/domain";
import type { ConsignmentState, Member, Product } from "@/lib/types";
import { SmartMoneyInput } from "./shared/smart-money-input";
import { Modal, ProductArt } from "./ui";
import { ProductFields } from "./shared/product-fields";
import { ProductPhotoInput } from "./shared/product-photo-input";

export default function ConsignmentPanel({
  user,
  collaborators,
}: {
  user: Member;
  collaborators: Member[];
}) {
  const admin = user.role === "admin";
  const [ownerId, setOwnerId] = useState(
    admin ? collaborators[0]?.id || "" : user.id,
  );
  const [state, setState] = useState<ConsignmentState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Product | null | undefined>(undefined);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [modalError, setModalError] = useState("");
  const [photo,setPhoto]=useState<File|null>(null);
  const [savedProductId,setSavedProductId]=useState<string|undefined>();
  const monthParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const month = `${monthParts.find((part) => part.type === "year")?.value}-${monthParts.find((part) => part.type === "month")?.value}-01`;

  useEffect(() => {
    if (!ownerId) return;
    let active = true;
    consignmentState(admin ? ownerId : undefined)
      .then((value) => {
        if (active) {
          setState(value);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [admin, ownerId]);

  const act = async (
    type:
      | "request_fee"
      | "set_fee"
      | "record_spending"
      | "confirm_fee"
      | "request_product_change"
      | "resolve_product_change",
    payload: {
      amount?: number;
      note?: string;
      product_id?: string;
      request_id?: string;
    } = {},
  ) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await consignmentAction(type, {
        ...payload,
        collaborator_id: admin ? ownerId : undefined,
        month,
      });
      setState(await consignmentState(admin ? ownerId : undefined));
      setNotice(
        type === "request_fee"
          ? "Đã gửi thông báo đóng phí cho quản lý."
          : type === "request_product_change"
            ? "Đã gửi yêu cầu cho quản lý."
            : "Đã lưu thay đổi.",
      );

      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const fee = state?.fees.find((f) => f.month === month);
  const revenue = Number(state?.revenue || 0);
  const commission = Math.round(revenue * 0.05);
  const spending =
    state?.spending.reduce((n, x) => n + Number(x.amount), 0) || 0;
  const productSales = new Map<string, { units: number; revenue: number }>();
  for (const sale of state?.product_sales || []) {
    productSales.set(sale.product_id, {
      units: sale.units,
      revenue: sale.revenue,
    });
  }
  const submitFee = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void act("set_fee", {
      amount: Number(new FormData(event.currentTarget).get("fee")),
    });
  };
  const submitSpending = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const form = event.currentTarget;
    void act("record_spending", {
      amount: Number(fields.get("amount")),
      note: String(fields.get("note") || "").trim(),
    }).then((saved) => {
      if (saved) form.reset();
    });
  };
  const saveProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();setBusy(true);setModalError("");
    const fields=new FormData(event.currentTarget);
    try {
      const saved=await saveConsignmentProduct({id:savedProductId || editing?.id,name:fields.get("name"),sku:fields.get("sku"),category:fields.get("category"),variant:fields.get("variant"),kind:fields.get("kind"),color:fields.get("color"),price:Number(fields.get("price")),stock:Number(fields.get("stock")),expected_stock:editing&&!savedProductId?Number(fields.get("expected_stock")):undefined,active:fields.get("active")==="on"});
      setSavedProductId(saved.id);
      if(photo){
        try {await uploadConsignmentPhoto(saved.id,photo);} catch(e){setState(await consignmentState());throw Error(`Sản phẩm đã lưu. Ảnh chưa tải được: ${(e as Error).message} Bấm lưu để thử lại.`);}
      }
      setState(await consignmentState());setEditing(undefined);setNotice("Đã lưu sản phẩm.");
    } catch(e) {setModalError((e as Error).message);} finally {setBusy(false);}
  };
  return (
    <div className="consignment-page">
      {admin && (
        <div className="consignment-owner-picker">
          <label htmlFor="consignment-owner">Cộng tác viên</label>
          <select
            id="consignment-owner"
            value={ownerId}
            onChange={(event) => {
              setOwnerId(event.target.value);
              setState(null);
              setLoading(true);
            }}
          >
            {collaborators.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {!ownerId ? (
        <section className="panel">
          <h2>Chưa có cộng tác viên</h2>
          <p>
            Thêm hồ sơ collaborator trong Nhân sự, sau đó gán sản phẩm ký gửi
            trong Sản phẩm.
          </p>
        </section>
      ) : loading ? (
        <div className="skeleton" aria-label="Đang tải ký gửi" />
      ) : (
        state && (
          <>
            <div className="consignment-intro">
              <div>
                <span className="eyebrow">KÝ GỬI / {state.owner.name}</span>
                <h2>{state.products.length} sản phẩm đang quản lý</h2>
              </div>
              <span className="badge">Hoa hồng nhân viên 5%</span>
            </div>
            <div className="consignment-metrics">
              <div>
                <span>Doanh thu sau giảm giá</span>
                <strong>{money(revenue)}</strong>
                <small>{state.units_sold} sản phẩm đã bán</small>
              </div>
              <div>
                <span>Hoa hồng nhân viên · 5%</span>
                <strong>{money(commission)}</strong>
                <small>Tính trên doanh thu thực thu</small>
              </div>
              <div>
                <span>Doanh thu sau hoa hồng</span>
                <strong>{money(revenue - commission)}</strong>
                <small>Chưa trừ phí ký gửi và chi tiêu</small>
              </div>
              <div>
                <span>Đã chi tiêu tại quán</span>
                <strong>{money(spending)}</strong>
                <small>{state.spending.length} khoản đã ghi nhận</small>
              </div>
            </div>
            <section className="consignment-fee panel">
              <div>
                <span className="eyebrow">
                  PHÍ KÝ GỬI / THÁNG {month.slice(5, 7)}
                </span>
                <h2>
                  {money(
                    Number(
                      fee?.amount ?? state.owner.consignment_fee ?? 4000000,
                    ),
                  )}
                </h2>
                <p>
                  {fee?.paid_at
                    ? `Đã xác nhận thu · ${date(fee.paid_at)}`
                    : fee?.requested_at
                      ? "Đã báo đóng phí · chờ quản lý xác nhận"
                      : "Chưa ghi nhận thanh toán tháng này"}
                </p>
              </div>
              {!fee?.paid_at &&
                (admin ? (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => void act("confirm_fee")}
                  >
                    Xác nhận đã thu
                  </button>
                ) : (
                  <button
                    className="primary"
                    disabled={busy || !!fee?.requested_at}
                    onClick={() => void act("request_fee")}
                  >
                    {fee?.requested_at ? "Đã gửi thông báo" : "Báo đã đóng phí"}
                  </button>
                ))}
            </section>
            {admin && (
              <div className="consignment-admin-actions">
                <form className="panel" onSubmit={submitFee}>
                  <h3>Phí mặc định hằng tháng</h3>
                  <label htmlFor="consignment-fee-input">Số tiền</label>
                  <SmartMoneyInput
                    id="consignment-fee-input"
                    name="fee"
                    type="number"
                    min="0"
                    required
                    key={ownerId + state.owner.consignment_fee}
                    defaultValue={state.owner.consignment_fee ?? 4000000}
                  />
                  <button className="secondary" disabled={busy}>
                    Cập nhật phí
                  </button>
                </form>
                <form className="panel" onSubmit={submitSpending}>
                  <h3>Ghi nhận chi tiêu tại quán</h3>
                  <label htmlFor="consignment-spend-amount">Số tiền</label>
                  <SmartMoneyInput
                    id="consignment-spend-amount"
                    name="amount"
                    type="number"
                    min="1"
                    required
                  />
                  <label htmlFor="consignment-spend-note">Nội dung</label>
                  <input
                    id="consignment-spend-note"
                    name="note"
                    maxLength={200}
                    required
                    placeholder="Ví dụ: mua áo tại quán"
                  />
                  <button className="secondary" disabled={busy}>
                    Ghi nhận chi tiêu
                  </button>
                </form>
              </div>
            )}
            <section className="panel">
              <div className="consignment-section-heading">
                <Package size={18} />
                <h3>Sản phẩm của {admin ? state.owner.name : "bạn"}</h3>
                {!admin && <button className="primary" onClick={() => {setModalError("");setPhoto(null);setSavedProductId(undefined);setEditing(null);}}>Thêm sản phẩm</button>}
              </div>
              {state.products.length ? (
                <div className="consignment-product-list">
                  {state.products.map((product) => {
                    const sold = productSales.get(product.id);
                    return (
                      <div key={product.id} className="consignment-product">
                        <div className="consignment-product-identity">
                          <ProductArt product={product} small />
                          <div>
                          <strong>{product.name}</strong>
                          <span>
                            {product.sku} · {product.variant}
                          </span>
                          </div>
                        </div>
                        <div>
                          <span className="badge">Ký gửi</span>
                          <strong>{money(product.price)}</strong>
                        </div>
                        <div className="consignment-product-foot">
                          <span>Tồn {product.stock}</span>
                          <span>Đã bán {sold?.units || 0}</span>
                          <span>Thực thu {money(sold?.revenue || 0)}</span>
                        </div>
                        {!admin && <div className="consignment-product-actions"><button className="secondary" onClick={() => { setModalError("");setPhoto(null);setSavedProductId(undefined); setEditing(product); }}>Sửa sản phẩm</button><button className="text-button" onClick={() => { setModalError(""); setStockProduct(product); }}>Điều chỉnh tồn</button></div>}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="muted">Chưa có sản phẩm ký gửi.</p>
              )}
            </section>
            <section className="panel" hidden={!admin || !state.requests.length}>
              <div className="consignment-section-heading">
                <ReceiptText size={18} />
                <h3>Yêu cầu chỉnh sản phẩm</h3>
              </div>
              {state.requests.length ? (
                state.requests.map((item) => (
                  <div className="consignment-event" key={item.id}>
                    <div>
                      <strong>
                        {state.products.find(
                          (product) => product.id === item.product_id,
                        )?.name || "Sản phẩm đã chuyển chủ"}
                      </strong>
                      <span>{item.note}</span>
                      <span>
                        {date(item.created_at)} ·{" "}
                        {item.resolved_at ? "Đã xử lý" : "Đang chờ"}
                      </span>
                    </div>
                    {admin && !item.resolved_at && (
                      <div className="consignment-request-actions">
                        <Link className="text-button" href="/admin/products">
                          Mở sản phẩm
                        </Link>
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() =>
                            void act("resolve_product_change", {
                              request_id: item.id,
                            })
                          }
                        >
                          Đã xử lý
                        </button>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="muted">Chưa có yêu cầu chỉnh sản phẩm.</p>
              )}
            </section>
            <div className="consignment-lists">
              <section className="panel">
                <div className="consignment-section-heading">
                  <Bell size={18} />
                  <h3>Thông báo bán hàng</h3>
                </div>
                {state.sales.length ? (
                  state.sales.slice(0, 12).map((sale, index) => (
                    <div
                      className="consignment-event"
                      key={`${sale.order_number}-${sale.product_id}-${index}`}
                    >
                      <div>
                        <strong>{sale.name}</strong>
                        <span>
                          {sale.order_number} · {date(sale.created_at)} ·{" "}
                          {sale.quantity} sản phẩm
                        </span>
                      </div>
                      <b>{money(sale.amount)}</b>
                    </div>
                  ))
                ) : (
                  <p className="muted">Chưa có đơn bán sản phẩm ký gửi.</p>
                )}
              </section>
              <section className="panel">
                <div className="consignment-section-heading">
                  <ReceiptText size={18} />
                  <h3>Chi tiêu & phí tháng</h3>
                </div>
                {state.spending.slice(0, 6).map((item) => (
                  <div className="consignment-event" key={item.id}>
                    <div>
                      <strong>{item.note}</strong>
                      <span>{date(item.created_at)} · Chi tiêu tại quán</span>
                    </div>
                    <b>{money(item.amount)}</b>
                  </div>
                ))}
                {state.fees.slice(0, 6).map((item) => (
                  <div className="consignment-event" key={item.id}>
                    <div>
                      <strong>Phí ký gửi tháng {item.month.slice(5, 7)}</strong>
                      <span>
                        {item.paid_at
                          ? "Đã thu"
                          : item.requested_at
                            ? "Chờ xác nhận"
                            : "Chưa thu"}
                      </span>
                    </div>
                    <b>{money(item.amount)}</b>
                  </div>
                ))}
                {!state.spending.length && !state.fees.length && (
                  <p className="muted">Chưa có khoản nào được ghi nhận.</p>
                )}
              </section>
            </div>
          </>
        )
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {editing !== undefined && <Modal title={editing ? "Sửa sản phẩm" : "Thêm sản phẩm ký gửi"} close={() => {if(!busy)setEditing(undefined);}}>
        <form className="stack-form" onSubmit={saveProduct}>
          <ProductPhotoInput product={editing} onChange={setPhoto} disabled={busy} />
          <ProductFields product={editing} collaborators={[]} own />
          <label className="consignment-active"><input type="checkbox" name="active" defaultChecked={editing?.active ?? true} />Đang bán</label>
          {modalError && <p className="form-error" role="alert">{modalError}</p>}
          <div className="modal-actions"><button className="secondary" type="button" disabled={busy} onClick={()=>setEditing(undefined)}>Hủy</button><button className="primary" disabled={busy}>{busy ? "Đang lưu…" : "Lưu sản phẩm"}</button></div>
        </form>
      </Modal>}
      {stockProduct && <Modal title={`Tồn kho · ${stockProduct.name}`} close={() => {if(!busy)setStockProduct(null);}}>
        <form className="stack-form" onSubmit={async event => {
          event.preventDefault();const fields=new FormData(event.currentTarget);setBusy(true);setModalError("");
          try {await adjustConsignmentStock(stockProduct.id,Number(fields.get("quantity")),String(fields.get("reason")));setState(await consignmentState());setStockProduct(null);}catch(e){setModalError((e as Error).message);}finally{setBusy(false);}
        }}>
          <p>Hiện có {stockProduct.stock} sản phẩm.</p>
          <label className="field"><span>Thay đổi số lượng (âm để giảm)</span><input name="quantity" type="number" step="1" min="-999999" max="999999" required /></label>
          <label className="field"><span>Lý do</span><input name="reason" maxLength={200} required /></label>
          {modalError && <p className="form-error" role="alert">{modalError}</p>}
          <button className="primary" disabled={busy}>{busy ? "Đang lưu…" : "Lưu điều chỉnh"}</button>
        </form>
      </Modal>}
      {notice && (
        <p className="form-hint" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Clock3 } from "lucide-react";
import { date, money } from "@/lib/domain";
import { execute, isDemo, request, snapshot } from "@/lib/client";
import type { ReconciliationCheckpoint, ReconciliationState, Snapshot } from "@/lib/types";
import { SmartMoneyInput } from "./shared/smart-money-input";

async function loadState(): Promise<ReconciliationState> {
  if (!isDemo()) return request("reconciliation/state");
  const data: Snapshot = await snapshot();
  const checkpoints = data.reconciliation_checkpoints || [];
  const previous = checkpoints[0];
  const openExpenses = previous ? (data.reconciliation_movements || []).filter(item => item.kind === "expense" && item.at > previous.created_at) : [];
  return {
    checkpoints,
    unclassified_expenses: openExpenses.map(item => data.expenses.find(expense => expense.id === item.expense_id)).filter((item): item is Snapshot["expenses"][number] => !!item && !item.payment_method),
  };
}

function Difference({ value, label }: { value: number | null; label: string }) {
  if (value === null) return <span className="badge">Mốc gốc</span>;
  return <span className={`badge ${value === 0 ? "" : "warning"}`}>
    {value === 0 ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
    {label}: {value === 0 ? "Khớp" : money(value)}
  </span>;
}

function CheckpointCard({ item, previous }: { item: ReconciliationCheckpoint; previous?: ReconciliationCheckpoint }) {
  const baseline = !item.previous_id;
  const alert = !baseline && (item.cash_variance !== 0 || item.tech_variance_net !== 0);
  return <article className="checkpoint-card panel">
    <div className="checkpoint-card-head">
      <div><span className="eyebrow">{baseline ? "MỐC GỐC" : `TỪ ${previous ? date(previous.created_at) : "MỐC TRƯỚC"}`}</span><h3>{date(item.created_at)}</h3></div>
      <span className={`badge ${alert ? "warning" : ""}`}>{baseline ? "Bắt đầu theo dõi" : alert ? "Có chênh lệch" : "Đã khớp"}</span>
    </div>
    <div className="checkpoint-balances">
      <div><span>Số dư tiền mặt</span><strong>{money(item.actual_cash)}</strong><Difference value={item.cash_variance} label="Lệch" /></div>
      <div><span>Số dư tiền tech</span><strong>{money(item.actual_tech)}</strong><Difference value={item.tech_variance_net} label="Lệch sau phí" /></div>
    </div>
    {!baseline && <div className="checkpoint-breakdown">
      <div><span>Tiền mặt</span><b>Thu {money(item.sales_cash || 0)} − chi {money(item.expense_cash || 0)} = {money(item.expected_cash_delta || 0)}</b><small>Số dư thực thay đổi {money(item.actual_cash_delta || 0)}</small></div>
      <div><span>Tech · gồm phí thẻ</span><b>Chuyển khoản {money(item.sales_transfer || 0)} + thẻ {money(item.sales_card || 0)} − chi {money((item.expense_transfer || 0) + (item.expense_card || 0))} = {money(item.expected_tech_gross_delta || 0)}</b><small>Chênh so với số dư thực: {money(item.tech_variance_gross || 0)}</small></div>
      <div><span>Tech · sau phí thẻ {item.card_fee_percent}%</span><b>{money(item.expected_tech_gross_delta || 0)} − {money(item.card_fee || 0)} = {money(item.expected_tech_net_delta || 0)}</b><small>Số dư thực thay đổi {money(item.actual_tech_delta || 0)}</small></div>
    </div>}
    {item.note && <p className="checkpoint-note"><strong>Ghi chú:</strong> {item.note}</p>}
    {alert && <p className="checkpoint-alert">Chênh lệch là số dư thực thay đổi trừ thu ròng ghi trong app. Kiểm tra giao dịch ngoài app, phí ngân hàng và nguồn tiền chi; ghi chú giúp giải thích nhưng không xóa cảnh báo.</p>}
  </article>;
}

export default function ReconciliationPanel() {
  const [state, setState] = useState<ReconciliationState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formVersion, setFormVersion] = useState(0);
  const [methods, setMethods] = useState<Record<string, "cash" | "bank_transfer" | "card">>({});
  useEffect(() => {
    let active = true;
    loadState().then(value => { if (active) setState(value); }).catch(e => { if (active) setError((e as Error).message); });
    return () => { active = false; };
  }, []);
  const refresh = async () => setState(await loadState());
  async function checkpoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const payload = {actual_cash:Number(fields.get("actual_cash")),actual_tech:Number(fields.get("actual_tech")),card_fee_percent:Number(fields.get("card_fee_percent")),note:String(fields.get("note") || "").trim()};
    setBusy(true);setError("");setNotice("");
    try {
      if (isDemo()) await execute({type:"reconciliation_checkpoint",payload});
      else await request("reconciliation/checkpoint",payload);
      await refresh();
      setNotice("Đã lưu checkpoint và đối chiếu số dư.");
      setFormVersion(version => version + 1);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function classify(id: string) {
    const payment_method = methods[id];
    if (!payment_method) { setError("Chọn nguồn tiền của khoản chi."); return; }
    setBusy(true);setError("");
    try {
      if (isDemo()) await execute({type:"reconciliation_classify",payload:{id,payment_method}});
      else await request("reconciliation/classify",{id,payment_method});
      await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  if (!state && !error) return <div className="skeleton" aria-label="Đang tải checkpoint" />;
  const previous = state?.checkpoints[0];
  return <div className="reconciliation-page">
    <section className="panel checkpoint-form-panel">
      <div className="checkpoint-card-head"><div><span className="eyebrow">ĐỐI CHIẾU / ADMIN</span><h2>{previous ? "Tạo checkpoint mới" : "Thiết lập mốc gốc"}</h2></div><Clock3 size={20} /></div>
      <p>{previous ? `So với số dư đã chốt lúc ${date(previous.created_at)}. App tính thu và chi từ mốc đó đến lúc bạn bấm lưu.` : "Nhập số dư thực tế hiện tại. Lần đầu chỉ lưu mốc gốc; lần kế tiếp mới tính chênh lệch."}</p>
      <form key={formVersion} onSubmit={checkpoint} className="checkpoint-form">
        <label>Tiền mặt đang có<SmartMoneyInput name="actual_cash" type="number" min="0" required /></label>
        <label>Tiền tech trong tài khoản<SmartMoneyInput name="actual_tech" type="number" min="0" required /></label>
        <label>Phí quẹt thẻ (%)<input name="card_fee_percent" type="number" min="0" max="100" step="0.01" defaultValue="4" required /></label>
        <label className="checkpoint-note-field">Ghi chú<textarea name="note" maxLength={1000} placeholder="Ví dụ: đã dùng 700.000đ từ tài khoản cho mục đích ngoài app" /></label>
        {!!state?.unclassified_expenses.length && <p className="checkpoint-form-blocked" role="status">Phân loại {state.unclassified_expenses.length} khoản chi bên dưới để tiếp tục.</p>}
        <button className="primary" disabled={busy || !!state?.unclassified_expenses.length}>{busy ? "Đang đối chiếu…" : previous ? "Lưu checkpoint & đối chiếu" : "Lưu mốc gốc"}</button>
      </form>
    </section>
    {!!state?.unclassified_expenses.length && <section className="panel checkpoint-unclassified"><h2>Phân loại khoản chi trước khi chốt</h2><p>Những khoản chi cũ chưa ghi nguồn tiền sẽ làm kết quả thiếu chính xác.</p>{state.unclassified_expenses.map(item => <div className="checkpoint-expense" key={item.id}><div><strong>{item.note}</strong><span>{date(item.created_at)} · {money(item.amount)}</span></div><select aria-label={`Nguồn tiền chi ${item.note}`} value={methods[item.id] || ""} onChange={event => setMethods({...methods,[item.id]:event.target.value as "cash" | "bank_transfer" | "card"})}><option value="">Nguồn tiền</option><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option></select><button className="secondary" disabled={busy} onClick={() => void classify(item.id)}>Lưu</button></div>)}</section>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="form-hint" role="status">{notice}</p>}
    <section className="checkpoint-history"><h2>Lịch sử checkpoint <span className="count">{state?.checkpoints.length || 0}</span></h2>{state?.checkpoints.length ? state.checkpoints.map(item => <CheckpointCard key={item.id} item={item} previous={state.checkpoints.find(checkpoint => checkpoint.id === item.previous_id)} />) : <p className="muted">Chưa có checkpoint nào.</p>}</section>
  </div>;
}

"use client";
import { useEffect, useState, type FormEvent } from "react";
import { consignmentReport } from "@/lib/client";
import { money, date, businessDay } from "@/lib/domain";
import type { ConsignmentReport } from "@/lib/types";

type Mode="month"|"custom"|"all";
function monthRange(month:string){const [year,number]=month.split("-").map(Number);return {from:month+"-01",to:new Date(Date.UTC(year,number,0)).toISOString().slice(0,10)};}
export default function CollaboratorReports() {
  const [today]=useState(()=>businessDay(new Date().toISOString()));
  const [mode,setMode]=useState<Mode>("month");
  const [month,setMonth]=useState(today.slice(0,7));
  const [from,setFrom]=useState(today.slice(0,7)+"-01");
  const [to,setTo]=useState(today);
  const [query,setQuery]=useState<{from:string|null;to:string|null;offset:number}>(()=>({...monthRange(today.slice(0,7)),offset:0}));
  const [report,setReport]=useState<ConsignmentReport|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{let active=true;
    consignmentReport(query.from,query.to,query.offset).then(value=>{if(active){setReport(value);setError("");}}).catch(e=>{if(active){setReport(null);setError((e as Error).message);}}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[query]);
  const load=(range:{from:string|null;to:string|null},offset=0)=>{setLoading(true);setQuery({...range,offset});};
  const apply=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();if(mode==='custom'&&from>to){setError('Ngày kết thúc phải từ ngày bắt đầu trở đi.');return;}load(mode==='all'?{from:null,to:null}:mode==='month'?monthRange(month):{from,to});};
  return <div className="consignment-page collaborator-report">
    <form className="panel collaborator-report-filters" onSubmit={apply}>
      <div className="report-segmented-control" role="group" aria-label="Chế độ báo cáo">
        {([{value:'month',label:'Theo tháng'},{value:'custom',label:'Tùy chọn'},{value:'all',label:'Toàn bộ'}] as const).map(item=><button key={item.value} type="button" aria-pressed={mode===item.value} className={mode===item.value?'active':''} onClick={()=>{setMode(item.value);if(item.value==='all')load({from:null,to:null});else if(item.value==='month'&&month)load(monthRange(month));}}>{item.label}</button>)}
      </div>
      <div className="collaborator-report-range">
        {mode==='month'&&<label className="field"><span>Tháng báo cáo</span><input type="month" aria-label="Tháng báo cáo" value={month} required onChange={e=>setMonth(e.target.value)}/></label>}
        {mode==='custom'&&<><label className="field"><span>Từ ngày</span><input type="date" value={from} required max={to} onChange={e=>setFrom(e.target.value)}/></label><label className="field"><span>Đến ngày</span><input type="date" value={to} required min={from} onChange={e=>setTo(e.target.value)}/></label></>}
        <button className="secondary" disabled={loading}>Xem báo cáo</button>
      </div>
      <p className="form-hint">{query.from ? `Kỳ đang xem: ${query.from.split('-').reverse().join('/')} – ${query.to!.split('-').reverse().join('/')}`:'Kỳ đang xem: Toàn bộ thời gian'} · Giờ Việt Nam</p>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <div className="skeleton collaborator-report-skeleton" aria-label="Đang tải báo cáo"/> : report && <>
      <section className="consignment-metrics" aria-label="Tổng hợp trong kỳ">
        <div><span>Doanh thu sau giảm giá</span><strong>{money(report.revenue)}</strong><small>{report.orders} đơn · {report.units} sản phẩm</small></div>
        <div><span>Giá trị trước giảm giá</span><strong>{money(report.gross)}</strong><small>Giảm giá phân bổ: {money(report.discount)}</small></div>
        <div><span>Hoa hồng nhân viên · 5%</span><strong>{money(report.commission)}</strong><small>Trên doanh thu thực thu</small></div>
        <div><span>Doanh thu sau hoa hồng</span><strong>{money(report.revenue-report.commission)}</strong><small>Bình quân/đơn: {money(report.orders?Math.round(report.revenue/report.orders):0)}</small></div>
      </section>
      <section className="panel collaborator-report-costs"><h2>Chi tiêu & phí đã đóng trong kỳ</h2><div><span>Chi tiêu tại quán</span><strong>{money(report.spending)}</strong></div><div><span>Phí ký gửi đã xác nhận thu</span><strong>{money(report.fees_paid)}</strong></div><p className="form-hint">Theo ngày phát sinh chi tiêu và ngày xác nhận đóng phí. Hai khoản này hiển thị riêng, chưa trừ vào doanh thu sau hoa hồng.</p></section>
      <div className="consignment-lists">
        <section className="panel"><h2>Theo sản phẩm</h2>{report.products.length?report.products.map((p,index)=><div className="consignment-event" key={p.product_id+'-'+index}><div><strong>{p.name}</strong><span>{p.variant} · {p.units} sản phẩm</span></div><b>{money(p.revenue)}</b></div>):<p className="muted">Chưa có sản phẩm bán trong kỳ.</p>}</section>
        <section className="panel"><h2>Theo người bán</h2>{report.sellers.length?report.sellers.map(s=><div className="consignment-event" key={s.seller_id}><div><strong>{s.seller_name}</strong><span>{s.orders} đơn · {s.units} sản phẩm</span></div><b>{money(s.revenue)}</b></div>):<p className="muted">Chưa có lượt bán trong kỳ.</p>}</section>
      </div>
      <details className="panel collaborator-report-breakdown"><summary>Doanh thu theo tháng <span className="badge">{report.months.length}</span></summary>{report.months.map(m=><div className="consignment-event" key={m.month}><div><strong>{m.month.split('-').reverse().join('/')}</strong><span>{m.orders} đơn · {m.units} sản phẩm</span></div><b>{money(m.revenue)}</b></div>)}</details>
      <details className="panel collaborator-report-breakdown"><summary>Doanh thu theo ngày <span className="badge">{report.days.length}</span></summary>{report.days.map(d=><div className="consignment-event" key={d.day}><div><strong>{d.day.split('-').reverse().join('/')}</strong><span>{d.orders} đơn · {d.units} sản phẩm</span></div><b>{money(d.revenue)}</b></div>)}</details>
      <section className="panel"><div className="consignment-section-heading"><h2>Lịch sử bán hàng</h2><span className="badge">{report.total} dòng hàng</span></div>
        {report.sales.length ? report.sales.map((sale,index)=><article className="consignment-sale-row" key={`${sale.order_number}-${sale.product_id}-${index}`}><div><strong>{sale.name}</strong><span>{sale.variant} · {sale.quantity} sản phẩm</span><span>{sale.order_number} · {date(sale.created_at)}</span><span>Người bán: <b>{sale.seller_name || 'Nhân viên cũ'}</b></span></div><strong>{money(sale.amount)}</strong></article>):<p className="muted">Không có đơn bán trong khoảng thời gian này.</p>}
        {!!report.total&&<div className="consignment-pagination"><button className="secondary" disabled={query.offset===0} onClick={()=>load(query,Math.max(0,query.offset-25))}>Trước</button><span>{query.offset+1}–{Math.min(query.offset+25,report.total)} / {report.total}</span><button className="secondary" disabled={query.offset+25>=report.total} onClick={()=>load(query,query.offset+25)}>Sau</button></div>}
      </section>
    </>}
  </div>;
}

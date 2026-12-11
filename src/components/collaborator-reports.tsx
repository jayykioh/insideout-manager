"use client";
import { useEffect, useState } from "react";
import { consignmentSales, consignmentState } from "@/lib/client";
import { money, date } from "@/lib/domain";
import type { ConsignmentSalesPage, ConsignmentState } from "@/lib/types";

export default function CollaboratorReports() {
  const [page,setPage]=useState<ConsignmentSalesPage|null>(null);
  const [summary,setSummary]=useState<ConsignmentState|null>(null);
  const [offset,setOffset]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{let active=true;
    Promise.all([consignmentSales(offset),consignmentState()]).then(([sales,state])=>{if(active){setPage(sales);setSummary(state);setError("");}}).catch(e=>{if(active)setError((e as Error).message);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[offset]);
  const changePage=(next:number)=>{setLoading(true);setOffset(next);};
  return <div className="consignment-page">
    {error && <p className="form-error" role="alert">{error}</p>}
    {summary && <div className="consignment-metrics">
      <div><span>Doanh thu sau giảm giá</span><strong>{money(summary.revenue)}</strong><small>{summary.units_sold} sản phẩm đã bán</small></div>
      <div><span>Hoa hồng nhân viên · 5%</span><strong>{money(Math.round(summary.revenue*.05))}</strong><small>Trên doanh thu thực thu</small></div>
      <div><span>Sau hoa hồng</span><strong>{money(summary.revenue-Math.round(summary.revenue*.05))}</strong><small>Chưa trừ phí và chi tiêu</small></div>
    </div>}
    <section className="panel"><div className="consignment-section-heading"><h2>Lịch sử bán hàng</h2>{page && <span className="badge">{page.total} lượt bán</span>}</div>
      {loading ? <div className="skeleton" aria-label="Đang tải báo cáo"/> : page?.sales.length ? page.sales.map((sale,index)=><article className="consignment-sale-row" key={`${sale.order_number}-${sale.product_id}-${index}`}>
        <div><strong>{sale.name}</strong><span>{sale.variant} · {sale.quantity} sản phẩm</span><span>{sale.order_number} · {date(sale.created_at)}</span><span>Người bán: <b>{sale.seller_name || "Nhân viên cũ"}</b></span></div>
        <strong>{money(sale.amount)}</strong>
      </article>) : !error && <p className="muted">Chưa có đơn bán sản phẩm ký gửi của bạn.</p>}
      {!!page?.total && <div className="consignment-pagination"><button className="secondary" disabled={loading||offset===0} onClick={()=>changePage(Math.max(0,offset-25))}>Trước</button><span>{offset+1}–{Math.min(offset+25,page.total)} / {page.total}</span><button className="secondary" disabled={loading||offset+25>=page.total} onClick={()=>changePage(offset+25)}>Sau</button></div>}
    </section>
  </div>;
}

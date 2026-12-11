"use client";

import { useState } from "react";
import { Banknote, CreditCard, Download, Landmark, UserCircle } from "lucide-react";
import type { Snapshot } from "@/lib/types";
import { businessDay, money } from "@/lib/domain";
import { consignmentRevenueByOwner, productSalesAfterDiscount } from "@/lib/report-metrics";

export default function Reports({ data }: { data: Snapshot }) {
  const [today] = useState(() => businessDay(new Date().toISOString()));
  const monthStart = today.slice(0, 7) + "-01";
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const orders = data.orders.filter((order) =>
    order.status === "completed" &&
    businessDay(order.created_at) >= from &&
    businessDay(order.created_at) <= to,
  );

  const revenue = orders.reduce((sum, order) => sum + order.total, 0);
  const discounts = orders.reduce((sum, order) => sum + order.discount, 0);
  const costKnown = orders.every((order) => order.cost_total !== undefined);
  const collaboratorPayable = [...consignmentRevenueByOwner(orders).values()]
    .reduce((sum, amount) => sum + amount - Math.round(amount * 0.05), 0);
  const cost = orders.reduce((sum, order) => sum + (order.cost_total ?? 0), 0) + collaboratorPayable;
  const feeIncome = (data.consignment_fees || [])
    .filter(fee => fee.paid_at && businessDay(fee.paid_at) >= from && businessDay(fee.paid_at) <= to)
    .reduce((sum, fee) => sum + fee.amount, 0);
  const expense = data.expenses
    .filter((item) => businessDay(item.created_at) >= from && businessDay(item.created_at) <= to)
    .reduce((sum, item) => sum + item.amount, 0);
  const payments = [
    { label: "Tiền mặt", amount: orders.reduce((sum, order) => sum + order.cash, 0), icon: Banknote, kind: "cash" },
    { label: "Chuyển khoản", amount: orders.reduce((sum, order) => sum + order.transfer, 0), icon: Landmark, kind: "transfer" },
    { label: "Quẹt thẻ", amount: orders.reduce((sum, order) => sum + order.card, 0), icon: CreditCard, kind: "card" },
  ];
  const days = Array.from(new Set(orders.map((order) => businessDay(order.created_at))))
    .sort()
    .reverse()
    .map((day) => {
      const dayOrders = orders.filter((order) => businessDay(order.created_at) === day);
      return {
        day,
        count: dayOrders.length,
        revenue: dayOrders.reduce((sum, order) => sum + order.total, 0),
      };
    });
  const maxDailyRevenue = Math.max(1, ...days.map((day) => day.revenue));
  const products = productSalesAfterDiscount(orders).slice(0, 10);
  const maxProductRevenue = Math.max(1, ...products.map((product) => product.revenue));
  const members = data.members.map((member) => {
    const memberOrders = orders.filter((order) => order.user_id === member.id);
    return {
      member,
      count: memberOrders.length,
      revenue: memberOrders.reduce((sum, order) => sum + order.total, 0),
    };
  }).filter((member) => member.count > 0).sort((a, b) => b.revenue - a.revenue);
  const maxMemberRevenue = Math.max(1, ...members.map((member) => member.revenue));

  function exportCsv() {
    const rows = [
      ["Ngày", "Số đơn", "Doanh thu sau giảm giá"],
      ...days.slice().reverse().map((day) => [day.day, day.count, day.revenue]),
    ];
    const url = URL.createObjectURL(new Blob(
      ["\uFEFF" + rows.map((row) => row.join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ));
    const link = document.createElement("a");
    link.href = url;
    link.download = `doanh-thu-${from}-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="report-page">
      <div className="report-toolbar-modern">
        <div className="report-segmented-control" role="group" aria-label="Khoảng thời gian nhanh">
          {[
            { label: "Hôm nay", start: today },
            { label: "Tháng này", start: monthStart },
            { label: "Toàn bộ", start: "2020-01-01" },
          ].map(({ label, start }) => (
            <button
              key={label}
              type="button"
              className={from === start && to === today ? "active" : ""}
              aria-pressed={from === start && to === today}
              onClick={() => { setFrom(start); setTo(today); }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="report-toolbar-tools">
          <div className="report-date-inputs">
            <label className="field">
              <span>Từ ngày</span>
              <input aria-label="Báo cáo từ ngày" type="date" value={from} max={to}
                onChange={(event) => { if (event.target.value) setFrom(event.target.value); }} />
            </label>
            <label className="field">
              <span>Đến ngày</span>
              <input aria-label="Báo cáo đến ngày" type="date" value={to} min={from}
                onChange={(event) => { if (event.target.value) setTo(event.target.value); }} />
            </label>
          </div>
          <button type="button" className="secondary report-export" onClick={exportCsv}>
            <Download size={16} aria-hidden="true" />
            Tải CSV
          </button>
        </div>
      </div>

      <section className="report-overview" aria-label="Kết quả trong kỳ">
        <div className="panel report-revenue">
          <span>Doanh thu sau giảm giá</span>
          <strong className="money">{money(revenue)}</strong>
          <div className="report-revenue-meta">
            <span>{orders.length} đơn hoàn thành</span>
            <span>Giảm giá: {money(discounts)}</span>
          </div>
        </div>
        <section className="panel report-payments">
          <div className="section-toolbar">
            <div>
              <h2>Phương thức thanh toán</h2>
              <p>Số tiền thực nhận sau giảm giá</p>
            </div>
          </div>
          <div className="report-payment-list">
            {payments.map(({ label, amount, icon: Icon, kind }) => (
              <div key={kind} className={`report-payment-badge is-${kind}`}>
                <span><Icon size={17} aria-hidden="true" />{label}</span>
                <strong className="money">{money(amount)}</strong>
              </div>
            ))}
          </div>
        </section>
      </section>

      <div className="report-metrics">
        {[
          { label: "Giá vốn + phải trả ký gửi", value: costKnown ? money(cost) : "Thiếu dữ liệu" },
          { label: "Lãi gộp", value: costKnown ? money(revenue - cost) : "Chưa xác định" },
          { label: "Chi phí", value: money(expense) },
          { label: "Kết quả vận hành", value: costKnown ? money(revenue + feeIncome - cost - expense) : "Chưa xác định", emphasis: true },
        ].map(({ label, value, emphasis }) => (
          <div key={label} className={`panel report-metric${emphasis ? " is-result" : ""}`}>
            <span>{label}</span>
            <strong className="money">{value}</strong>
          </div>
        ))}
      </div>
      <p className="report-explainer">
        Kết quả vận hành = doanh thu bán hàng + phí ký gửi đã thu ({money(feeIncome)}) − giá vốn − phần phải trả cộng tác viên − chi phí đã ghi nhận. Hoa hồng 5% vào bảng lương nhân viên; chưa trừ lương nếu chưa ghi thành khoản chi.
      </p>

      <div className="report-panels">
        <section className="panel report-list-panel">
          <div className="section-toolbar"><h2>Doanh thu theo ngày</h2></div>
          {days.length ? (
            <div className="report-list">
              {days.map((day) => (
                <div key={day.day} className="report-list-row">
                  <div className="report-list-copy">
                    <strong>{day.day.split("-").reverse().join("/")}</strong>
                    <span>{day.count} đơn hoàn thành</span>
                  </div>
                  <strong className="money report-list-value">{money(day.revenue)}</strong>
                  <div className="report-bar-track" aria-hidden="true">
                    <div className="report-bar-fill" style={{ transform: `scaleX(${day.revenue / maxDailyRevenue})` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="report-empty">Chưa có giao dịch trong kỳ này.</p>}
        </section>

        <section className="panel report-list-panel">
          <div className="section-toolbar">
            <div>
              <h2>Sản phẩm bán chạy</h2>
              <p>Doanh thu đã phân bổ giảm giá theo từng sản phẩm</p>
            </div>
          </div>
          {products.length ? (
            <div className="report-list">
              {products.map((product, index) => (
                <div key={product.productId} className="report-list-row">
                  <div className="report-list-copy">
                    <strong><span className="report-rank">{index + 1}.</span> {product.name}</strong>
                    <span>{product.variant ? `${product.variant} · ` : ""}{product.quantity} sản phẩm</span>
                  </div>
                  <strong className="money report-list-value">{money(product.revenue)}</strong>
                  <div className="report-bar-track" aria-hidden="true">
                    <div className="report-bar-fill" style={{ transform: `scaleX(${product.revenue / maxProductRevenue})` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="report-empty">Chưa có sản phẩm bán trong kỳ này.</p>}
        </section>
      </div>

      <section className="panel report-list-panel report-staff-panel">
        <div className="section-toolbar"><h2>Doanh số nhân viên</h2></div>
        {members.length ? (
          <div className="report-list">
            {members.map(({ member, count, revenue: memberRevenue }) => (
              <div key={member.id} className="report-list-row">
                <div className="report-list-copy">
                  <strong><UserCircle size={15} aria-hidden="true" />{member.name}</strong>
                  <span>{count} đơn hoàn thành</span>
                </div>
                <strong className="money report-list-value">{money(memberRevenue)}</strong>
                <div className="report-bar-track" aria-hidden="true">
                  <div className="report-bar-fill" style={{ transform: `scaleX(${memberRevenue / maxMemberRevenue})` }} />
                </div>
              </div>
            ))}
          </div>
        ) : <p className="report-empty">Chưa có doanh số trong kỳ này.</p>}
      </section>

      {data.products.some((product) => product.stock < 0) && (
        <section className="panel settings-form">
          <h2>Cần đối soát tồn kho</h2>
          {data.products.filter((product) => product.stock < 0).map((product) => (
            <p key={product.id} className="form-error">{product.name} · {product.sku}: {product.stock}</p>
          ))}
        </section>
      )}
    </div>
  );
}

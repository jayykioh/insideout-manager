"use client";
import { useState } from "react";
import { Download, UserCircle } from "lucide-react";
import type { Snapshot } from "@/lib/types";
import { businessDay, money } from "@/lib/domain";
export default function Reports({ data }: { data: Snapshot }) {
  const [today] = useState(() => businessDay(new Date().toISOString()));
  const [from, setFrom] = useState(today.slice(0, 7) + "-01"),
    [to, setTo] = useState(today);
  const orders = data.orders.filter(
    (o) =>
      o.status === "completed" &&
      businessDay(o.created_at) >= from &&
      businessDay(o.created_at) <= to,
  );
  const revenue = orders.reduce((n, o) => n + o.total, 0),
    cost = orders.reduce((n, o) => n + (o.cost_total || 0), 0),
    expense = data.expenses
      .filter(
        (e) =>
          businessDay(e.created_at) >= from && businessDay(e.created_at) <= to,
      )
      .reduce((n, e) => n + e.amount, 0),
    costKnown = orders.every((o) => o.cost_total !== undefined);
  const days = Array.from(new Set(orders.map((o) => businessDay(o.created_at))))
    .sort()
    .map((day) => ({
      day,
      revenue: orders
        .filter((o) => businessDay(o.created_at) === day)
        .reduce((n, o) => n + o.total, 0),
      count: orders.filter((o) => businessDay(o.created_at) === day).length,
    }));
  const maxDailyRevenue = Math.max(1, ...days.map((day) => day.revenue));
  const memberSales = data.members.map((member) => {
    const memberOrders = orders.filter((order) => order.user_id === member.id);
    return {
      member,
      orders: memberOrders,
      total: memberOrders.reduce((sum, order) => sum + order.total, 0),
    };
  });
  const maxMemberRevenue = Math.max(1, ...memberSales.map((member) => member.total));
  const productSales = new Map<string, { quantity: number; total: number }>();
  orders.forEach((order) =>
    order.lines.forEach((line) => {
      const current = productSales.get(line.product_id) ?? { quantity: 0, total: 0 };
      current.quantity += line.quantity;
      current.total += line.price * line.quantity;
      productSales.set(line.product_id, current);
    }),
  );
  const top = data.products
    .map((p) => ({ name: p.name, ...productSales.get(p.id) }))
    .map((product) => ({ ...product, quantity: product.quantity ?? 0, total: product.total ?? 0 }))
    .filter((p) => p.quantity)
    .sort((a, b) => b.total - a.total);
  const figures = [
    ["Doanh thu", money(revenue)],
    ["Giá vốn", costKnown ? money(cost) : "Thiếu dữ liệu lịch sử"],
    ["Lãi gộp", costKnown ? money(revenue - cost) : "Chưa xác định"],
    ["Chi phí vận hành", money(expense)],
    [
      "Kết quả vận hành",
      costKnown ? money(revenue - cost - expense) : "Chưa xác định",
    ],
    ["Đơn hoàn thành", String(orders.length)],
  ];
  function exportCsv() {
    const rows = [
      ["Ngày", "Số đơn", "Doanh thu"],
      ...days.map((d) => [d.day, d.count, d.revenue]),
    ];
    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + rows.map((r) => r.join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "doanh-thu-" + from + "-" + to + ".csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <div className="report-toolbar-modern">
        <div className="report-date-inputs">
          <label className="field">
            <span>Từ ngày</span>
            <input
              aria-label="Báo cáo từ ngày"
              type="date"
              value={from}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Đến ngày</span>
            <input
              aria-label="Báo cáo đến ngày"
              type="date"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div className="report-segmented-control">
            <button
              type="button"
              className={from === today && to === today ? "active" : ""}
              onClick={() => {
                setFrom(today);
                setTo(today);
              }}
            >
              Hôm nay
            </button>
            <button
              type="button"
              className={from === today.slice(0, 7) + "-01" && to === today ? "active" : ""}
              onClick={() => {
                setFrom(today.slice(0, 7) + "-01");
                setTo(today);
              }}
            >
              Tháng này
            </button>
            <button
              type="button"
              className={from === "2020-01-01" && to === today ? "active" : ""}
              onClick={() => {
                setFrom("2020-01-01");
                setTo(today);
              }}
            >
              Toàn bộ
            </button>
          </div>
          <button className="secondary" style={{ height: 34, padding: "0 14px", gap: 6 }} onClick={exportCsv}>
            <Download size={14} />
            <span className="hide-on-mobile">Tải CSV</span>
          </button>
        </div>
      </div>

      <div className="report-figures-grid">
        {figures.map(([label, value]) => {
          const isErrorState = typeof value === "string" && (value.includes("Thiếu") || value.includes("Chưa"));
          const isResult = label === "Kết quả vận hành";
          return (
            <section key={label} className="panel report-stat-card">
              <span className="stat-label">{label}</span>
              <strong className={`stat-value ${isResult ? "accent" : ""} ${isErrorState ? "error-state" : ""}`}>
                {value}
              </strong>
            </section>
          );
        })}
      </div>

      <p className="form-hint" style={{ marginTop: -12, marginBottom: 20 }}>
        Kết quả vận hành = doanh thu − giá vốn tại thời điểm bán − chi phí ghi
        nhận. Chưa trừ lương nếu chưa được ghi thành khoản chi.
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))", gap: 20, marginBottom: 24 }}>
        <section className="panel" style={{ overflow: "hidden" }}>
          <div className="section-toolbar">
            <h2>Doanh thu theo ngày</h2>
          </div>
          {days.length ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {days.slice().reverse().map((d) => {
                const pct = Math.max(2, (d.revenue / maxDailyRevenue) * 100);
                const dayNum = d.day.slice(8, 10);
                const monthNum = d.day.slice(5, 7);
                return (
                  <div key={d.day} className="report-daily-row">
                    <div className="report-date-badge">
                      <span className="day-num">{dayNum}</span>
                      <span className="month-num">/{monthNum}</span>
                    </div>

                    <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                      <div className="report-bar-track">
                        <div className="report-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span style={{ fontSize: 11, color: "var(--muted)", fontWeight: 500 }}>
                        {d.count} đơn
                      </span>
                    </div>

                    <div className="money" style={{ fontSize: 14, fontWeight: 650, color: "var(--text)", textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                      {money(d.revenue)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="empty">Chưa có giao dịch trong kỳ này.</p>
          )}
        </section>

        <section className="panel">
          <div className="section-toolbar">
            <h2>Sản phẩm bán chạy</h2>
          </div>
          {top.length ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {top.slice(0, 10).map((p, i) => {
                const maxTotal = Math.max(1, top[0].total);
                const pct = Math.max(2, (p.total / maxTotal) * 100);
                const rankClass = i === 0 ? "top-1" : i === 1 ? "top-2" : i === 2 ? "top-3" : "";
                return (
                  <div
                    key={p.name}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "32px 1fr auto",
                      alignItems: "center",
                      gap: 12,
                      padding: "11px 18px",
                      borderBottom: i < Math.min(top.length, 10) - 1 ? "1px solid var(--border)" : "none",
                    }}
                  >
                    <span className={`report-rank-badge ${rankClass}`}>
                      #{String(i + 1).padStart(2, "0")}
                    </span>

                    <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 5 }}>
                      <span style={{ fontSize: 13, fontWeight: 550, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {p.name}
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ flex: 1 }} className="report-bar-track">
                          <div
                            className="report-bar-fill"
                            style={{
                              width: `${pct}%`,
                              background: i < 3 ? "var(--accent)" : "var(--muted)",
                            }}
                          />
                        </div>
                        <span style={{ fontSize: 11, color: "var(--muted)", flexShrink: 0 }}>{p.quantity} cái</span>
                      </div>
                    </div>

                    <div className="money" style={{ fontSize: 13, fontWeight: 650, color: "var(--text)", textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                      {money(p.total)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="empty">Chưa có dữ liệu bán hàng.</p>
          )}
        </section>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 20, marginBottom: 24 }}>
        <section className="panel settings-form">
          <h2>Phương thức thanh toán</h2>
          <div className="summary-row">
            <span>Tiền mặt</span>
            <strong className="money">{money(orders.reduce((n, o) => n + o.cash, 0))}</strong>
          </div>
          <div className="summary-row">
            <span>Chuyển khoản</span>
            <strong className="money">{money(orders.reduce((n, o) => n + o.transfer, 0))}</strong>
          </div>
        </section>
        <section className="panel">
          <div className="section-toolbar">
            <h2>Doanh số nhân viên</h2>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {memberSales.map(({ member: m, orders: memberOrders, total: memberTotal }, i) => {
              const pct = Math.max(2, (memberTotal / maxMemberRevenue) * 100);
              return (
                <div
                  key={m.id}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr auto",
                    alignItems: "center",
                    gap: 12,
                    padding: "11px 18px",
                    borderBottom: i < data.members.length - 1 ? "1px solid var(--border)" : "none",
                  }}
                >
                  <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 5 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <UserCircle size={14} style={{ color: "var(--muted)", flexShrink: 0 }} />
                      <span style={{ fontSize: 13, fontWeight: 550, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ flex: 1 }} className="report-bar-track">
                        <div
                          className="report-bar-fill"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span style={{ fontSize: 11, color: "var(--muted)", flexShrink: 0 }}>{memberOrders.length} đơn</span>
                    </div>
                  </div>
                  <div className="money" style={{ fontSize: 14, fontWeight: 650, color: "var(--text)", textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                    {money(memberTotal)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      {data.products.some((p) => p.stock < 0) && (
        <section className="panel settings-form">
          <h2>Cần đối soát tồn kho</h2>
          {data.products
            .filter((p) => p.stock < 0)
            .map((p) => (
              <p key={p.id} className="form-error">
                {p.name} · {p.sku}: {p.stock}
              </p>
            ))}
        </section>
      )}
    </>
  );
}

"use client";
import { useState } from "react";
import type { Member, Product } from "@/lib/types";
import { Field } from "@/components/ui";
import { SmartMoneyInput } from "./smart-money-input";

export function ProductFields({ product: p, collaborators, own = false }: { product: Product | null; collaborators: Member[]; own?: boolean }) {
  const [saleType, setSaleType] = useState(own ? "collaborator" : p?.sale_type || "shop");
  return (
    <>
      <Field label="Tên sản phẩm">
        <input name="name" required maxLength={120} placeholder="Ví dụ: Áo Tenace" defaultValue={p?.name} />
      </Field>
      {!own && <div className="form-grid consignment-source-fields">
        <Field label="Nguồn hàng">
          <select name="sale_type" value={saleType} onChange={(event) => setSaleType(event.target.value as "shop" | "collaborator")}>
            <option value="shop">Của cửa hàng</option>
            <option value="collaborator">Hàng ký gửi</option>
          </select>
        </Field>
        {saleType === "collaborator" && <Field label="Cộng tác viên ký gửi">
          <select name="collaborator_id" required defaultValue={p?.collaborator_id || ""}>
            <option value="">Chọn cộng tác viên</option>
            {collaborators.filter((member) => member.active || member.id === p?.collaborator_id).map((member) =>
              <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </Field>}
      </div>}
      <div className="form-grid">
        <Field label="SKU">
          <input name="sku" required maxLength={40} placeholder="Ví dụ: TNC-001" defaultValue={p?.sku} />
        </Field>
        <Field label="Danh mục">
          <select name="category" defaultValue={p?.category || "Áo thun"}>
            {["Áo thun", "Hoodie", "Quần", "Phụ kiện"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Biến thể">
          <input name="variant" required placeholder="Đen / M" defaultValue={p?.variant} />
        </Field>
        <Field label="Dáng sản phẩm">
          <select name="kind" defaultValue={p?.kind || "tee"}>
            <option value="tee">Áo thun</option>
            <option value="hoodie">Hoodie</option>
            <option value="pants">Quần</option>
            <option value="bag">Túi</option>
            <option value="cap">Mũ</option>
          </select>
        </Field>
      </div>
      <div className={saleType === "collaborator" ? "form-grid consignment-price-row" : "form-grid"}>
        <Field label="Giá bán (₫)">
          <SmartMoneyInput name="price" type="number" min="0" placeholder="Nhập giá bán" required defaultValue={p?.price} />
        </Field>
        {saleType === "shop" ? <Field label="Giá vốn (₫)">
          <SmartMoneyInput name="cost" type="number" min="0" required defaultValue={p?.cost} />
        </Field> : <input type="hidden" name="cost" value="0" />}
        <Field label={p ? "Số lượng tồn kho" : "Tồn kho ban đầu"}>
          <input name="stock" type="number" min="0" max="999999" step="1" required defaultValue={p?.stock || 0} />
          {p && <input name="expected_stock" type="hidden" value={p.stock} />}
        </Field>
        <Field label="Màu sản phẩm">
          <input name="color" type="color" defaultValue={p?.color || "#676b63"} />
        </Field>
      </div>
    </>
  );
}

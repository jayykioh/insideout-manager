"use client";
import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { ProductArt } from "@/components/ui";
import type { Product } from "@/lib/types";

export function ProductPhotoInput({product,onChange,disabled}:{product:Product|null;onChange:(file:File|null)=>void;disabled:boolean}) {
  const input=useRef<HTMLInputElement>(null);
  const previewRef=useRef("");
  const [preview,setPreview]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>()=>{if(previewRef.current)URL.revokeObjectURL(previewRef.current);},[]);
  const art:Product=product || {id:"",name:"Sản phẩm mới",sku:"",category:"Áo thun",variant:"",price:0,stock:0,active:true,color:"#676b63",kind:"tee"};
  return <div className="product-photo-field">
    <div className="product-photo-preview"><ProductArt product={{...art,image_url:preview || product?.image_url}} /></div>
    <div className="product-photo-controls">
      <strong>Ảnh sản phẩm</strong>
      <span>JPG, PNG hoặc WebP · tối đa 5 MB</span>
      <span>Ảnh tự cắt vuông ở giữa khi lưu.</span>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Chọn ảnh sản phẩm" disabled={disabled} onChange={event=>{
        const next=event.target.files?.[0];if(!next)return;
        if(!['image/jpeg','image/png','image/webp'].includes(next.type)||next.size>5*1024*1024){setError('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.');event.target.value='';return;}
        setError("");if(previewRef.current)URL.revokeObjectURL(previewRef.current);previewRef.current=URL.createObjectURL(next);setPreview(previewRef.current);onChange(next);
      }} />
      <div><button className="secondary" type="button" disabled={disabled} onClick={()=>input.current?.click()}><Camera size={16}/>{preview||product?.image_url ? "Đổi ảnh" : "Chọn ảnh"}</button>
        {preview && <button className="text-button" type="button" disabled={disabled} onClick={()=>{URL.revokeObjectURL(previewRef.current);previewRef.current="";setPreview("");onChange(null);if(input.current)input.current.value="";}}>Bỏ ảnh đã chọn</button>}</div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </div>;
}

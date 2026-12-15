"use strict";
const $ = id => document.getElementById(id);
const make = (tag, text, cls) => {const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
let catalogue={business:{},brands:[],products:[]};
let routes, currentRoute, filters;
const filterControls=new Map();
const safeImage=url=>{if(!url)return false;try{const parsed=new URL(url,location.href);return parsed.protocol==="https:"||parsed.origin===location.origin;}catch{return false;}};
function placeholder(){const el=make("div",undefined,"placeholder");el.innerHTML='<svg viewBox="0 0 100 80" fill="none" stroke="currentColor" stroke-width="3"><rect x="12" y="9" width="76" height="51" rx="5"/><path d="M50 60v10M34 70h32M22 49l18-18 12 12 9-9 17 15"/><circle cx="68" cy="22" r="4"/></svg>';el.append(make("span","Product image coming soon"));return el;}
function imageBox(product,cls="product-image",url=SPProducts.images(product)[0],alt=product.name){
    const box=make("div",undefined,cls);
    if(safeImage(url)){
        const img=make("img");img.src=url;img.alt=alt;img.loading="lazy";
        img.addEventListener("error",()=>box.replaceChildren(placeholder()));box.append(img);
    }else box.append(placeholder());
    return box;
}
function specificationList(product,cls){
    const specs=SPProducts.specs(product);
    if(!specs.length)return make("p","Specifications available on enquiry.",cls);
    const list=make("ul",undefined,cls);
    specs.forEach(s=>list.append(make("li",s)));
    return list;
}
function photoCarousel(product){
    const photos=SPProducts.images(product);
    const gallery=make("section",undefined,"product-gallery");
    gallery.setAttribute("aria-label","Product photos");
    const display=make("div",undefined,"gallery-display");
    gallery.append(display);
    if(photos.length<2){display.append(imageBox(product,"product-image dialog-image"));return gallery;}
    let index=0;
    const controls=make("div",undefined,"gallery-controls");
    const previous=make("button","‹","gallery-arrow"),next=make("button","›","gallery-arrow");
    previous.type=next.type="button";
    previous.setAttribute("aria-label","Previous photo");next.setAttribute("aria-label","Next photo");
    const counter=make("span",undefined,"gallery-counter");counter.setAttribute("aria-live","polite");
    const thumbs=make("div",undefined,"gallery-thumbnails");
    const buttons=photos.map((url,i)=>{
        const button=make("button",undefined,"gallery-thumbnail");
        button.type="button";button.setAttribute("aria-label","Show photo "+(i+1));
        button.append(imageBox(product,"thumbnail-image",url,""));
        button.onclick=()=>select(i);thumbs.append(button);return button;
    });
    function select(i){
        index=(i+photos.length)%photos.length;
        display.replaceChildren(imageBox(product,"product-image dialog-image",photos[index],product.name+" - photo "+(index+1)));
        counter.textContent=(index+1)+" / "+photos.length;
        buttons.forEach((button,j)=>{button.classList.toggle("active",j===index);button.setAttribute("aria-pressed",String(j===index));});
        const active=buttons[index];if(active.offsetLeft < thumbs.scrollLeft || active.offsetLeft+active.offsetWidth > thumbs.scrollLeft+thumbs.clientWidth)thumbs.scrollLeft=active.offsetLeft-thumbs.offsetLeft;
    }
    previous.onclick=()=>select(index-1);next.onclick=()=>select(index+1);
    gallery.addEventListener("keydown",e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();select(index+(e.key==="ArrowRight"?1:-1));}});
    controls.append(previous,counter,next);gallery.append(controls,thumbs);select(0);return gallery;
}
function productPrices(product){
    const mrp=SPProducts.formatPrice(product.mrp),ourPrice=SPProducts.formatPrice(product.ourPrice);
    if(mrp===null&&ourPrice===null)return null;
    const prices=make("div",undefined,"product-prices");
    // Only render available prices. A missing Our Price must not discount or replace MRP.
    const entries=[];
    if(mrp!==null)entries.push(["MRP",mrp,"mrp"]);
    if(ourPrice!==null)entries.push(["Our Price",ourPrice,"our-price"]);
    for(const [label,value,cls] of entries){
        const entry=make("div",undefined,"price-entry "+cls);
        const amount=make("span",value,"price-amount");
        if(cls==="mrp"&&ourPrice!==null&&Number(product.ourPrice)<Number(product.mrp))amount.classList.add("discounted-mrp");
        entry.append(make("span",label,"price-label"),amount);prices.append(entry);
    }
    return prices;
}
function brandName(id){return catalogue.brands.find(b=>b.id===id)?.name||id;}
function enquiry(product){$("product-dialog").close();$("enquiry-product").value=product?[brandName(product.brand),product.name,product.model].filter(Boolean).join(" · "):"";$("enquiry").scrollIntoView({behavior:"smooth"});$("enquiry-product").focus({preventScroll:true});}
function showDetails(p){
    const area=$("dialog-content");area.className="dialog-content";
    const heading=make("h3",p.name);heading.id="product-dialog-title";
    const dialog=$("product-dialog");dialog.setAttribute("aria-labelledby",heading.id);
    area.replaceChildren(photoCarousel(p),make("div",brandName(p.brand)+" / "+p.category,"tag"),heading);
    if(p.model)area.append(make("p",p.model,"product-model"));
    const tags=renderProductTags(p);if(tags)area.append(tags);
    const prices=productPrices(p);if(prices)area.append(prices);
    if(p.description)area.append(make("p",p.description));
    area.append(make("h4","Specifications","spec-heading"),specificationList(p,"detail-specs"));
    const button=make("button","Enquire about this product →","button");
    button.onclick=()=>enquiry(p);area.append(button);dialog.showModal();
}
function matchesGroup(value,selected){return !selected.length||selected.includes(value);}
function scopedProducts(){return catalogue.products.filter(p=>
    (currentRoute.type!=="brand"||p.brand===currentRoute.value)&&
    (currentRoute.type!=="category"||p.category===currentRoute.value));
}
function availableTags(brands,categories){
    const labels=new Map();
    for(const p of scopedProducts()){
        if(!matchesGroup(p.brand,brands)||!matchesGroup(p.category,categories))continue;
        for(const tag of SPProducts.tags(p)){
            const key=SPProducts.tagKey(tag);
            if(!labels.has(key))labels.set(key,tag);
        }
    }
    return [...labels.entries()].sort((a,b)=>a[1].localeCompare(b[1],"en-IN",{sensitivity:"base",numeric:true}));
}
function renderProductTags(product){
    const tags=SPProducts.tags(product);
    if(!tags.length)return null;
    const list=make("div",undefined,"product-tags");
    list.setAttribute("aria-label","Product tags");
    for(const tag of tags)list.append(make("span",tag,"product-tag"));
    return list;
}
function renderProducts(){
    if(!$("product-grid")||!currentRoute||currentRoute.type==="missing")return;
    const query=filters.search.toLowerCase().trim();
    const {brands,categories,tags,tagMode}=filters;
    const nameOrder=new Intl.Collator("en-IN",{sensitivity:"base",numeric:true});
    const matches=scopedProducts()
        .filter(p=>{
            const keys=SPProducts.tags(p).map(SPProducts.tagKey);
            const tagMatch=!tags.length||(tagMode==="all"?tags.every(t=>keys.includes(t)):tags.some(t=>keys.includes(t)));
            return matchesGroup(p.brand,brands)&&matchesGroup(p.category,categories)&&tagMatch&&
                [p.name,p.model,p.category,p.description,brandName(p.brand),...SPProducts.specs(p),...SPProducts.tags(p)].join(" ").toLowerCase().includes(query);
        })
        .sort((a,b)=>nameOrder.compare(String(a.name||"").trim(),String(b.name||"").trim()));
    $("result-count").textContent=matches.length+" product"+(matches.length===1?"":"s");
    const grid=$("product-grid");grid.replaceChildren();
    if(!matches.length){grid.append(make("div","No matching products. Try another filter or contact us about your requirements.","empty"));return;}
    for(const p of matches){
        const card=make("article",undefined,"product-card"),info=make("div",undefined,"product-info"),actions=make("div",undefined,"product-actions"),detail=make("button","View details","button outline"),ask=make("button","Enquire →","button");
        detail.onclick=()=>showDetails(p);ask.onclick=()=>enquiry(p);actions.append(detail,ask);
        const tag=make("div",undefined,"tag");
        const brandLink=make("a",brandName(p.brand)),categoryLink=make("a",p.category);
        catalogueLink(brandLink,routes.brands.get(p.brand)?.path||"/products");
        catalogueLink(categoryLink,categoryPath(p.category));
        tag.append(brandLink,make("span"," / "),categoryLink);
        info.append(tag,make("h3",p.name));
        if(p.model)info.append(make("p",p.model,"product-model"));
        const productTags=renderProductTags(p);if(productTags)info.append(productTags);
        info.append(specificationList(p,"overview-specs"),actions);card.append(imageBox(p),info);grid.append(card);
    }
}
function navigateCatalogue(path){
    const url=new URL(path,location.origin);
    location.href=SPRoutes.handoffURL(url.pathname,url.search,url.hash)||path;
}
function catalogueLink(link,path){
    link.href=path;
    link.addEventListener("click",event=>{
        if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        event.preventDefault();
        navigateCatalogue(path);
    });
    return link;
}
function renderBrands(){
    const grid=$("brand-grid");if(!grid)return;grid.replaceChildren();
    for(const b of catalogue.brands){
        const card=make("a",undefined,"brand-card"),logo=make("div",undefined,"brand-logo");
        catalogueLink(card,routes.brands.get(b.id)?.path||"/products");
        if(safeImage(b.logo)){const image=make("img");image.src=b.logo;image.alt=b.name;image.onerror=()=>logo.replaceChildren(make("span",b.name));logo.append(image);}else logo.textContent=b.name;
        card.append(logo,make("small",b.description||"Explore products"),make("span","Explore \u2192","arrow"));grid.append(card);
    }
}
function routeLinks(root,entries){
    if(!root)return;root.replaceChildren();
    for(const entry of entries){
        const link=catalogueLink(make("a",entry.label,"category-link"),entry.path);
        if(currentRoute?.path===entry.path)link.setAttribute("aria-current","page");
        root.append(link);
    }
}
// Category navigation on brand pages must retain the page's fixed brand scope.
function categoryPath(category){
    if(currentRoute?.type==="brand"){
        return SPRoutes.filterURL(currentRoute,{brands:[currentRoute.value],categories:[category],search:"",tags:[],tagMode:"any"});
    }
    return routes.categories.get(category)?.path||"/products";
}
// Native checkbox dropdowns support keyboard and touch without modifier keys.
const filterSettings={
    brands:{id:"brand",empty:"All brands",routeType:"brand"},
    categories:{id:"category",empty:"All categories",routeType:"category"},
    tags:{id:"tag",empty:"All tags"}
};
function scopeOptions(){
    const products=scopedProducts();
    const brands=new Set(products.map(p=>p.brand));
    return {
        brands:[...routes.brands.values()].filter(b=>currentRoute.type==="all"||currentRoute.type==="brand"&&b.value===currentRoute.value||brands.has(b.value)).map(b=>[b.value,b.label])
    };
}
function updateFilterSummary(group){
    const {id,empty,routeType}=filterSettings[group],control=filterControls.get(group),selected=filters[group];
    const labels=control.options.filter(([value])=>selected.includes(value)).map(([,label])=>label);
    const locked=currentRoute.type===routeType;
    $(id+"-summary").textContent=locked?currentRoute.label+" (fixed)":labels.length===1?labels[0]:labels.length>1?labels.length+" selected":empty;
    for(const [value,input] of control.inputs)input.checked=selected.includes(value);
    $(id+"-filter").classList.toggle("filter-locked",locked);
}
function renderFilterOptions(group,options){
    const {id,routeType}=filterSettings[group],root=$(id+"-options"),locked=currentRoute.type===routeType;
    root.replaceChildren();
    const inputs=new Map();
    filterControls.set(group,{options,inputs});
    if(!options.length)root.append(make("small","No options available.","filter-empty"));
    for(const [value,label] of options){
        const row=make("label",undefined,"filter-option"),input=make("input");
        input.type="checkbox";input.value=value;input.checked=filters[group].includes(value);input.disabled=locked;
        input.addEventListener("change",()=>{
            if(locked)return;
            filters[group]=input.checked?[...new Set([...filters[group],value])]:filters[group].filter(v=>v!==value);
            applyFilters(group);
        });
        inputs.set(value,input);row.append(input,make("span",label));root.append(row);
    }
    updateFilterSummary(group);
}
function reconcileCategories(){
    const categories=new Set(scopedProducts().filter(p=>matchesGroup(p.brand,filters.brands)).map(p=>p.category));
    const options=[...routes.categories.values()].filter(c=>categories.has(c.value)||currentRoute.type==="category"&&c.value===currentRoute.value).map(c=>[c.value,c.label]);
    const valid=new Set(options.map(([key])=>key));
    filters.categories=filters.categories.filter(value=>valid.has(value));
    renderFilterOptions("categories",options);
}
function reconcileTags(){
    const options=availableTags(filters.brands,filters.categories),valid=new Set(options.map(([key])=>key));
    filters.tags=filters.tags.filter(tag=>valid.has(tag));
    renderFilterOptions("tags",options);
}
function applyFilters(changed){
    if(!filters||currentRoute.type==="missing")return;
    if(changed==="brands"||changed==="reset")reconcileCategories();
    if(changed==="brands"||changed==="categories"||changed==="reset")reconcileTags();
    for(const group of Object.keys(filterSettings))updateFilterSummary(group);
    $("tag-mode").checked=filters.tagMode==="all";
    const url=SPRoutes.filterURL(currentRoute,filters)+(location.hash||"");
    history.replaceState(null,"",url);
    renderProducts();
}
function resetFilters(){
    if(!filters)return;
    filters=SPRoutes.selected(routes,currentRoute,"");
    $("search").value="";
    applyFilters("reset");
}
function initializeCatalogue(){
    const address=SPRoutes.restoreRoute(location.pathname,location.search,location.hash);
    if(address.restored)history.replaceState(null,"",address.pathname+address.search+address.hash);
    currentRoute=SPRoutes.resolve(routes,address.pathname);
    const title=$("catalogue-title"),crumb=$("catalogue-crumb");
    title.textContent=currentRoute.type==="brand"?currentRoute.label+" products":currentRoute.label;
    document.title=title.textContent+" | Source Peripherals";
    if(currentRoute.type!=="all")crumb.textContent=" / "+currentRoute.label;
    if(currentRoute.type==="all")$("catalogue-parent").setAttribute("aria-current","page");
    if(currentRoute.type==="missing"){
        $("catalogue-description").textContent="This brand or category could not be found. Browse the full catalogue instead.";
        $("result-count").textContent="";$("products").querySelector(".filters").hidden=true;
    }else if(currentRoute.type==="brand"){
        $("catalogue-description").textContent="Browse products from "+currentRoute.label+" and enquire for availability and quotations.";
    }else if(currentRoute.type==="category"){
        $("catalogue-description").textContent="Explore "+currentRoute.label+" across our brands.";
    }
    filters=SPRoutes.selected(routes,currentRoute,address.search);
    const choices=scopeOptions();
    const valid=new Set(choices.brands.map(([key])=>key));
    filters.brands=filters.brands.filter(value=>valid.has(value));
    renderFilterOptions("brands",choices.brands);
    reconcileCategories();
    $("search").value=filters.search;
    reconcileTags();
    $("tag-mode").checked=filters.tagMode==="all";
    if(currentRoute.type!=="missing"){
        const canonical=SPRoutes.filterURL(currentRoute,filters)+address.hash;
        if(canonical!==address.pathname+address.search+address.hash)history.replaceState(null,"",canonical);
    }
    $("catalogue-note").textContent=catalogue.demo?"Sample catalogue - illustrative entries":"";
    renderProducts();
}
function renderContact(){const b=catalogue.business||{};$("form-note").textContent=b.email?"Opens your email application with your enquiry.":"Contact details are not configured yet. You can copy the enquiry locally.";}
$("enquiry").addEventListener("submit",async e=>{e.preventDefault();const form=new FormData(e.currentTarget);const subject="Business enquiry — "+(form.get("product")||"Source Peripherals");const body=["Name: "+form.get("name"),"Company: "+form.get("company"),"Email: "+form.get("email"),"Phone: "+form.get("phone"),"Requirement: "+form.get("product"),"",form.get("message")].join("\n");if(catalogue.business.email){location.href="mailto:"+catalogue.business.email+"?subject="+encodeURIComponent(subject)+"&body="+encodeURIComponent(body);$("form-note").textContent="Your email application was requested. Please send the email there.";}else{try{await navigator.clipboard.writeText(subject+"\n\n"+body);$("form-note").textContent="Enquiry copied. Contact details will be added later.";}catch{const blob=new Blob([subject+"\n\n"+body],{type:"text/plain"});const a=make("a","Download enquiry");a.href=URL.createObjectURL(blob);a.download="source-peripherals-enquiry.txt";$("form-note").replaceChildren(a);}}});
if($("product-grid")){
    $("search").addEventListener("input",()=>{if(filters){filters.search=$("search").value;applyFilters("search");}});
    $("tag-mode").addEventListener("change",()=>{if(filters){filters.tagMode=$("tag-mode").checked?"all":"any";applyFilters("tagMode");}});
    $("reset-filters").onclick=resetFilters;
    const dropdowns=Object.values(filterSettings).map(({id})=>$(id+"-filter"));
    for(const dropdown of dropdowns){
        dropdown.addEventListener("toggle",()=>{if(dropdown.open)for(const other of dropdowns)if(other!==dropdown)other.open=false;});
        dropdown.addEventListener("keydown",event=>{if(event.key==="Escape"){dropdown.open=false;dropdown.querySelector("summary").focus();}});
    }
    document.addEventListener("click",event=>{for(const dropdown of dropdowns)if(!dropdown.contains(event.target))dropdown.open=false;});
    $("close-dialog").onclick=()=>$("product-dialog").close();
    $("product-dialog").addEventListener("click",e=>{if(e.target===$("product-dialog"))$("product-dialog").close();});
}
$("menu-toggle").onclick=()=>{const opened=$("navigation").classList.toggle("open");$("menu-toggle").setAttribute("aria-expanded",String(opened));};document.querySelectorAll("#navigation a").forEach(a=>a.onclick=()=>{$("navigation").classList.remove("open");$("menu-toggle").setAttribute("aria-expanded","false");});$("year").textContent=new Date().getFullYear();
(SPCloud.configured?SPCloud.load().then(row=>row.data):fetch("/data/catalogue.json").then(r=>{if(!r.ok)throw Error("Catalogue unavailable");return r.json();})).then(data=>{
    catalogue=data;routes=SPRoutes.build(catalogue);
    if($("product-grid"))initializeCatalogue();
    else {renderBrands();routeLinks($("category-grid"),routes.categories.values());}
    renderContact();
}).catch(()=>{
    if($("result-count"))$("result-count").textContent="Catalogue could not be loaded. Please try again later.";
    else if($("brand-grid"))$("brand-grid").append(make("p","Brands could not be loaded. Please try again later."));
    renderContact();
});

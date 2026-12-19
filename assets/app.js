"use strict";
const $ = id => document.getElementById(id);
const make = (tag, text, cls) => {const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
let catalogue={business:{},brands:[],products:[]};
let routes, currentRoute, filters;
const productsPerPage=15;
let currentPage=1;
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
function cardPhotoCarousel(product){
    const photos=SPProducts.images(product);
    if(photos.length<2)return imageBox(product);
    const gallery=make("div",undefined,"card-photo-carousel");
    const display=make("div",undefined,"card-photo-display");
    const controls=make("div",undefined,"card-photo-controls");
    const dots=make("div",undefined,"card-photo-dots");
    dots.setAttribute("role","group");
    dots.setAttribute("aria-label","Choose product photo");
    const dotButtons=photos.map((_,i)=>{
        const dot=make("button",undefined,"card-photo-dot");
        dot.type="button";dot.setAttribute("aria-label","Show product photo "+(i+1));
        dot.onclick=()=>select(i);dots.append(dot);return dot;
    });
    let index=0,startX=0,startY=0;
    function select(i){
        index=(i+photos.length)%photos.length;
        display.replaceChildren(imageBox(product,"product-image",photos[index],product.name+" - photo "+(index+1)));
        dotButtons.forEach((dot,i)=>{
            dot.classList.toggle("active",i===index);
            dot.setAttribute("aria-pressed",String(i===index));
        });
        const active=dotButtons[index];
        if(active.offsetLeft<dots.scrollLeft) dots.scrollLeft=active.offsetLeft;
        else if(active.offsetLeft+active.offsetWidth>dots.scrollLeft+dots.clientWidth)
            dots.scrollLeft=active.offsetLeft+active.offsetWidth-dots.clientWidth;
    }
    display.addEventListener("touchstart",event=>{
        startX=event.touches[0].clientX;startY=event.touches[0].clientY;
    },{passive:true});
    display.addEventListener("touchend",event=>{
        const dx=event.changedTouches[0].clientX-startX,dy=event.changedTouches[0].clientY-startY;
        if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.5)select(index+(dx<0?1:-1));
    },{passive:true});
    controls.append(dots);gallery.append(display,controls);select(0);
    return gallery;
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
function categoryLabel(product){
    return [SPRoutes.categoryName(product),SPRoutes.subcategoryName(product)].filter(Boolean).join(" / ");
}
function enquiry(product){$("product-dialog").close();$("enquiry-product").value=product?[brandName(product.brand),product.name,product.model].filter(Boolean).join(" · "):"";$("enquiry").scrollIntoView({behavior:"smooth"});$("enquiry-product").focus({preventScroll:true});}
function showDetails(p){
    const area=$("dialog-content");area.className="dialog-content";
    const heading=make("h3",p.name);heading.id="product-dialog-title";
    const dialog=$("product-dialog");dialog.setAttribute("aria-labelledby",heading.id);
    area.replaceChildren(photoCarousel(p),make("div",brandName(p.brand)+" / "+categoryLabel(p),"tag"),heading);
    if(SPProducts.outOfStock(p))area.append(make("span","Out of stock","stock-badge"));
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
    (currentRoute.type!=="category"||SPRoutes.categoryName(p)===currentRoute.value));
}
function availableTags(brands,categories){
    const labels=new Map();
    for(const p of scopedProducts()){
        if(!matchesGroup(p.brand,brands)||!matchesGroup(SPRoutes.categoryValue(routes,p),categories))continue;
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
function catalogueURL(hash=location.hash||""){
    const url=SPRoutes.filterURL(currentRoute,filters,routes);
    return url+(currentPage>1?(url.includes("?")?"&":"?")+"page="+currentPage:"")+hash;
}
function changePage(page){
    if(page===currentPage)return;
    currentPage=page;
    renderProducts();
    history.replaceState(null,"",catalogueURL());
    const count=$("result-count");
    count.focus({preventScroll:true});
    count.scrollIntoView({block:"start"});
}
function renderPagination(totalPages){
    const nav=$("catalogue-pagination");
    nav.replaceChildren();
    nav.hidden=totalPages<=1;
    if(nav.hidden)return;
    function pageButton(label,page,disabled=false,accessibleLabel=label){
        const button=make("button",label,"pagination-button");
        button.type="button";
        button.disabled=disabled;
        button.setAttribute("aria-label",accessibleLabel);
        button.onclick=()=>changePage(page);
        return button;
    }
    nav.append(pageButton("Previous",currentPage-1,currentPage===1,"Previous page"));
    let previous=0;
    const visible=[...new Set([1,currentPage-1,currentPage,currentPage+1,totalPages])]
        .filter(page=>page>=1&&page<=totalPages).sort((a,b)=>a-b);
    for(const page of visible){
        if(page>previous+1){const gap=make("span","…","pagination-gap");gap.setAttribute("aria-hidden","true");nav.append(gap);}
        const button=pageButton(String(page),page,page===currentPage,"Page "+page);
        if(page===currentPage)button.setAttribute("aria-current","page");
        nav.append(button);
        previous=page;
    }
    nav.append(pageButton("Next",currentPage+1,currentPage===totalPages,"Next page"));
}
function renderProducts(){
    if(!$("product-grid")||!currentRoute||currentRoute.type==="missing")return;
    const query=filters.search.toLowerCase().trim();
    const {brands,categories,tags,tagMode,stock}=filters;
    const nameOrder=new Intl.Collator("en-IN",{sensitivity:"base",numeric:true});
    const matches=scopedProducts()
        .filter(p=>{
            const keys=SPProducts.tags(p).map(SPProducts.tagKey);
            const tagMatch=!tags.length||(tagMode==="all"?tags.every(t=>keys.includes(t)):tags.some(t=>keys.includes(t)));
            const stockMatch=stock==="all"||(stock==="out-of-stock"?SPProducts.outOfStock(p):!SPProducts.outOfStock(p));
            return matchesGroup(p.brand,brands)&&matchesGroup(SPRoutes.categoryValue(routes,p),categories)&&tagMatch&&stockMatch&&
                [p.name,p.model,p.category,categoryLabel(p),p.description,brandName(p.brand),...SPProducts.specs(p),...SPProducts.tags(p)].join(" ").toLowerCase().includes(query);
        })
        .sort((a,b)=>nameOrder.compare(String(a.name||"").trim(),String(b.name||"").trim()));
    const totalPages=Math.ceil(matches.length/productsPerPage);
    currentPage=Math.max(1,Math.min(currentPage,totalPages));
    const start=(currentPage-1)*productsPerPage,end=Math.min(start+productsPerPage,matches.length);
    $("result-count").textContent=totalPages>1?"Showing "+(start+1)+"–"+end+" of "+matches.length+" products":matches.length+" product"+(matches.length===1?"":"s");
    renderPagination(totalPages);
    const grid=$("product-grid");grid.replaceChildren();
    if(!matches.length){grid.append(make("div","No matching products. Try another filter or contact us about your requirements.","empty"));return;}
    for(const p of matches.slice(start,end)){
        const card=make("article",undefined,"product-card"),info=make("div",undefined,"product-info"),actions=make("div",undefined,"product-actions"),detail=make("button","View details","button outline"),ask=make("button","Enquire →","button");
        detail.onclick=()=>showDetails(p);ask.onclick=()=>enquiry(p);actions.append(detail,ask);
        const tag=make("div",undefined,"tag");
        const brandLink=make("a",brandName(p.brand)),categoryLink=make("a",categoryLabel(p));
        catalogueLink(brandLink,routes.brands.get(p.brand)?.path||"/products");
        catalogueLink(categoryLink,categoryPath(p));
        tag.append(brandLink,make("span"," / "),categoryLink);
        info.append(tag,make("h3",p.name));
        if(SPProducts.outOfStock(p))info.append(make("span","Out of stock","stock-badge"));
        if(p.model)info.append(make("p",p.model,"product-model"));
        const productTags=renderProductTags(p);if(productTags)info.append(productTags);
        info.append(specificationList(p,"overview-specs"),actions);card.append(cardPhotoCarousel(p),info);grid.append(card);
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
function categorySelectionPath(entry){
    const route=routes.categories.get(entry.category);
    return SPRoutes.filterURL(route,{brands:[],categories:[entry.value],search:"",tags:[],tagMode:"any"},routes);
}
function renderHeaderMenus(){
    const brands=$("nav-brand-links"),products=$("nav-product-links");
    if(!brands||!products)return;
    brands.replaceChildren();products.replaceChildren();
    for(const brand of routes.brands.values())brands.append(catalogueLink(make("a",brand.label),brand.path));
    for(const group of SPRoutes.categoryTree(routes.categoryOptions.values())){
        const section=make("div",undefined,"nav-category-group");
        const path=routes.categories.get(group.label).path;
        if(!group.children.length){
            section.append(catalogueLink(make("a",group.label,"nav-category-title"),path));
        }else{
            const disclosure=make("details",undefined,"nav-category-disclosure");
            const summary=make("summary",group.label,"nav-category-title");
            const panel=make("div",undefined,"nav-subcategory-panel");
            panel.append(catalogueLink(make("a","All "+group.label,"nav-all-link"),path));
            for(const child of group.children)panel.append(catalogueLink(make("a",child.label,"nav-category-child"),categorySelectionPath(child.entries[0])));
            disclosure.append(summary,panel);
            disclosure.addEventListener("pointerenter",event=>{
                if(event.pointerType!=="mouse"||!desktopHover())return;
                for(const other of products.querySelectorAll(".nav-category-disclosure"))if(other!==disclosure)other.open=false;
                disclosure.open=true;
            });
            disclosure.addEventListener("pointerleave",event=>{
                if(event.pointerType==="mouse"&&desktopHover()&&!disclosure.querySelector(":focus-visible"))disclosure.open=false;
            });
            disclosure.addEventListener("toggle",()=>{
                if(!disclosure.open||!desktopHover())return;
                const rect=summary.getBoundingClientRect();
                disclosure.classList.toggle("flyout-left",window.innerWidth-rect.right<260&&rect.left>=260);
                const box=panel.getBoundingClientRect();
                panel.style.top=Math.min(0,window.innerHeight-box.bottom-8)+"px";
            });
            disclosure.addEventListener("keydown",event=>{
                if(event.key==="Escape"&&disclosure.open){
                    event.preventDefault();event.stopPropagation();disclosure.open=false;summary.focus();
                }
            });
            section.append(disclosure);
        }
        products.append(section);
    }
}
// Category navigation on brand pages must retain the page's fixed brand scope.
function categoryPath(product){
    const category=SPRoutes.categoryName(product),subcategory=SPRoutes.subcategoryName(product);
    const entries=[...routes.categoryOptions.values()].filter(entry=>entry.category===category&&(!subcategory||entry.subcategory===subcategory));
    if(currentRoute?.type==="brand"){
        const available=new Set(scopedProducts().map(p=>SPRoutes.categoryValue(routes,p)));
        return SPRoutes.filterURL(currentRoute,{brands:[currentRoute.value],categories:entries.filter(entry=>available.has(entry.value)).map(entry=>entry.value),search:"",tags:[],tagMode:"any"},routes);
    }
    if(subcategory&&entries.length)return categorySelectionPath(entries[0]);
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
    let labels;
    if(group==="categories"&&control.tree){
        labels=[];
        for(const node of control.tree){
            if(node.entries.every(entry=>selected.includes(entry.value)))labels.push(node.label);
            else{
                if(node.direct.some(entry=>selected.includes(entry.value)))labels.push(node.label+" (unspecified type)");
                for(const child of node.children)if(child.entries.some(entry=>selected.includes(entry.value)))labels.push(child.label);
            }
        }
        for(const {input,values} of control.rows){
            const count=values.filter(value=>selected.includes(value)).length;
            input.checked=count===values.length;
            input.indeterminate=count>0&&count<values.length;
        }
    }else labels=control.options.filter(([value])=>selected.includes(value)).map(([,label])=>label);
    const locked=group==="categories"?control.locked:false;
    const defaultLabel=group==="categories"&&currentRoute.type==="category"?currentRoute.label:empty;
    $(id+"-summary").textContent=locked?currentRoute.label:labels.length===1?labels[0]:labels.length>1?labels.length+" selected":defaultLabel;
    $(id+"-summary").title=$(id+"-summary").textContent;
    for(const [value,input] of control.inputs)input.checked=selected.includes(value);
    $(id+"-filter").classList.toggle("filter-locked",locked);
}
function renderFilterOptions(group,options){
    const {id,routeType}=filterSettings[group],root=$(id+"-options"),locked=false;
    root.replaceChildren();
    const inputs=new Map();
    if(group==="brands"&&currentRoute.type==="brand"){
        const brands=[...routes.brands.values()];
        filterControls.set(group,{options:brands.map(b=>[b.value,b.label]),inputs});
        root.append(catalogueLink(make("a","All brands","filter-option"),"/products"));
        for(const brand of brands){
            const link=catalogueLink(make("a",brand.label,"filter-option"),brand.path);
            if(brand.value===currentRoute.value)link.setAttribute("aria-current","page");
            root.append(link);
        }
        updateFilterSummary(group);
        return;
    }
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
function renderCategoryOptions(entries){
    const root=$("category-options"),locked=currentRoute.type==="category"&&entries.length===1&&entries[0].value===currentRoute.value,tree=SPRoutes.categoryTree(entries),rows=[];
    root.replaceChildren();
    filterControls.set("categories",{tree,rows,locked,options:[],inputs:new Map()});
    if(!tree.length)root.append(make("small","No options available.","filter-empty"));
    function add(label,items,cls){
        const values=items.map(entry=>entry.value),row=make("label",undefined,"filter-option"),input=make("input");
        row.classList.add(cls);
        input.type="checkbox";input.value=values.length===1?values[0]:label;input.disabled=locked;
        input.addEventListener("change",()=>{
            if(locked)return;
            filters.categories=input.checked?[...new Set([...filters.categories,...values])]:filters.categories.filter(value=>!values.includes(value));
            applyFilters("categories");
        });
        rows.push({input,values});row.append(input,make("span",label));root.append(row);
    }
    for(const group of tree){
        add(group.label,group.entries,"category-filter-parent");
        if(group.children.length){
            for(const child of group.children)add(child.label,child.entries,"category-filter-child");
            if(group.direct.length)add("Unspecified type",group.direct,"category-filter-child");
        }
    }
    updateFilterSummary("categories");
}
function reconcileCategories(){
    const categories=new Set(scopedProducts().filter(p=>matchesGroup(p.brand,filters.brands)).map(p=>SPRoutes.categoryValue(routes,p)));
    const options=[...routes.categoryOptions.values()].filter(c=>categories.has(c.value));
    const valid=new Set(options.map(entry=>entry.value));
    filters.categories=filters.categories.filter(value=>valid.has(value));
    renderCategoryOptions(options);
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
    $("stock-filter").value=filters.stock;
    currentPage=1;
    renderProducts();
    history.replaceState(null,"",catalogueURL());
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
    const requestedPage=Number(new URLSearchParams(address.search).get("page"));
    currentPage=Number.isSafeInteger(requestedPage)&&requestedPage>0?requestedPage:1;
    const choices=scopeOptions();
    const valid=new Set(choices.brands.map(([key])=>key));
    filters.brands=filters.brands.filter(value=>valid.has(value));
    renderFilterOptions("brands",choices.brands);
    reconcileCategories();
    $("search").value=filters.search;
    reconcileTags();
    $("tag-mode").checked=filters.tagMode==="all";
    $("stock-filter").value=filters.stock;
    $("catalogue-note").textContent=catalogue.demo?"Sample catalogue - illustrative entries":"";
    renderProducts();
    if(currentRoute.type!=="missing"){
        const canonical=catalogueURL(address.hash);
        if(canonical!==address.pathname+address.search+address.hash)history.replaceState(null,"",canonical);
    }
}
function renderContact(){const b=catalogue.business||{};$("form-note").textContent=b.email?"Opens your email application with your enquiry.":"Contact details are not configured yet. You can copy the enquiry locally.";}
$("enquiry").addEventListener("submit",async e=>{e.preventDefault();const form=new FormData(e.currentTarget);const subject="Business enquiry — "+(form.get("product")||"Source Peripherals");const body=["Name: "+form.get("name"),"Company: "+form.get("company"),"Email: "+form.get("email"),"Phone: "+form.get("phone"),"Requirement: "+form.get("product"),"",form.get("message")].join("\n");if(catalogue.business.email){location.href="mailto:"+catalogue.business.email+"?subject="+encodeURIComponent(subject)+"&body="+encodeURIComponent(body);$("form-note").textContent="Your email application was requested. Please send the email there.";}else{try{await navigator.clipboard.writeText(subject+"\n\n"+body);$("form-note").textContent="Enquiry copied. Contact details will be added later.";}catch{const blob=new Blob([subject+"\n\n"+body],{type:"text/plain"});const a=make("a","Download enquiry");a.href=URL.createObjectURL(blob);a.download="source-peripherals-enquiry.txt";$("form-note").replaceChildren(a);}}});
if($("product-grid")){
    $("search").addEventListener("input",()=>{if(filters){filters.search=$("search").value;applyFilters("search");}});
    $("tag-mode").addEventListener("change",()=>{if(filters){filters.tagMode=$("tag-mode").checked?"all":"any";applyFilters("tagMode");}});
    $("stock-filter").addEventListener("change",()=>{if(filters){filters.stock=$("stock-filter").value;applyFilters("stock");}});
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
const navigation=$("navigation"),menuToggle=$("menu-toggle"),navDropdowns=[$("nav-brands"),$("nav-products")].filter(Boolean);
const desktopHover=()=>window.matchMedia("(min-width:1051px) and (hover:hover) and (pointer:fine)").matches;
function closeNavigation(){
    navigation.classList.remove("open");menuToggle.setAttribute("aria-expanded","false");
    for(const dropdown of navDropdowns)dropdown.open=false;
}
menuToggle.onclick=()=>{
    const opened=navigation.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded",String(opened));
    if(!opened)for(const dropdown of navDropdowns)dropdown.open=false;
};
for(const dropdown of navDropdowns){
    dropdown.addEventListener("pointerenter",event=>{if(event.pointerType==="mouse"&&desktopHover())dropdown.open=true;});
    dropdown.addEventListener("pointerleave",event=>{if(event.pointerType==="mouse"&&desktopHover()&&!dropdown.contains(document.activeElement))dropdown.open=false;});
    dropdown.addEventListener("focusout",event=>{if(desktopHover()&&!dropdown.contains(event.relatedTarget)&&!dropdown.matches(":hover"))dropdown.open=false;});
    dropdown.addEventListener("toggle",()=>{if(dropdown.open)for(const other of navDropdowns)if(other!==dropdown)other.open=false;});
    dropdown.addEventListener("keydown",event=>{if(event.key==="Escape"&&dropdown.open){event.preventDefault();event.stopPropagation();dropdown.open=false;dropdown.querySelector("summary").focus();}});
}
navigation.addEventListener("click",event=>{if(event.target.closest("a"))closeNavigation();});
navigation.addEventListener("keydown",event=>{if(event.key==="Escape"){closeNavigation();if(!desktopHover())menuToggle.focus();}});
document.addEventListener("click",event=>{if(!navigation.contains(event.target)&&!menuToggle.contains(event.target))closeNavigation();});
$("year").textContent=new Date().getFullYear();
(SPCloud.configured?SPCloud.load().then(row=>row.data):fetch("/data/catalogue.json").then(r=>{if(!r.ok)throw Error("Catalogue unavailable");return r.json();})).then(data=>{
    catalogue=data;routes=SPRoutes.build(catalogue);
    renderHeaderMenus();
    if($("product-grid"))initializeCatalogue();
    else {renderBrands();routeLinks($("category-grid"),routes.categories.values());}
    renderContact();
}).catch(()=>{
    if($("result-count"))$("result-count").textContent="Catalogue could not be loaded. Please try again later.";
    else if($("brand-grid"))$("brand-grid").append(make("p","Brands could not be loaded. Please try again later."));
    renderContact();
});

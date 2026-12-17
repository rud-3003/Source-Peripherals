"use strict";
window.SPRoutes = (() => {
    const slug = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/&/g," and ").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
    const reserved = new Set(["products","admin","assets","data","fonts","tools","api","brands","categories","index","404","vercel"]);
    // Category and Subcategory are independent, user-assigned product fields.
    const categoryName=product=>String(product.category??"").trim();
    const subcategoryName=product=>String(product.subcategory??"").trim();
    const categoryPair=(category,subcategory)=>JSON.stringify([category,subcategory]);
    function categoryValue(routes,product){return routes.categoryPairs.get(categoryPair(categoryName(product),subcategoryName(product)))?.value;}
    function categoryTree(entries){
        const groups=new Map();
        for(const entry of entries){
            const {category:group,subcategory:child}=entry;
            if(!groups.has(group))groups.set(group,{label:group,entries:[],direct:[],children:[]});
            const node=groups.get(group);
            node.entries.push(entry);
            if(!child){node.direct.push(entry);continue;}
            let sub=node.children.find(item=>item.label===child);
            if(!sub){sub={label:child,entries:[]};node.children.push(sub);}
            sub.entries.push(entry);
        }
        const byLabel=(a,b)=>a.label.localeCompare(b.label,"en-IN",{sensitivity:"base",numeric:true});
        for(const group of groups.values())group.children.sort(byLabel);
        return [...groups.values()].sort(byLabel);
    }
    function build(data){
        const used = new Set(reserved), paths = new Map(), brands = new Map(), categories = new Map();
        const add = (type,value,label) => {
            const base = slug(label) || slug(value) || "item";
            let name = base;
            if(used.has(name))name=type+"-"+base;
            let n=2, candidate=name;
            while(used.has(candidate))candidate=name+"-"+n++;
            used.add(candidate);
            const entry={type,value,label,path:"/"+candidate};
            paths.set(entry.path,entry);
            (type==="brand"?brands:categories).set(value,entry);
        };
        const brandList=[...(data.brands||[])].sort((a,b)=>a.name.localeCompare(b.name)||String(a.id).localeCompare(String(b.id)));
        for(const b of brandList)add("brand",b.id,b.name);
        const categoryList=[...new Set((data.products||[]).map(categoryName).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
        for(const category of categoryList)add("category",category,category);
        const children=new Map(categoryList.map(category=>[category,new Set()]));
        for(const product of data.products||[])children.get(categoryName(product))?.add(subcategoryName(product));
        const categoryOptions=new Map(),categoryPairs=new Map();
        for(const [category,labels] of children){
            for(const subcategory of labels){
                const pair=categoryPair(category,subcategory);
                // Keep legacy category-only filters and URLs compatible.
                let value=labels.size===1&&!subcategory?category:pair;
                while(categoryOptions.has(value)||value!==category&&categories.has(value))value="@"+value;
                const option={value,category,subcategory,pair,path:categories.get(category).path};
                categoryOptions.set(value,option);categoryPairs.set(pair,option);
            }
        }
        return {paths,brands,categories,categoryOptions,categoryPairs};
    }
    function resolve(routeMap,pathname){
        const path=pathname.replace(/\/+$/,"").toLowerCase()||"/";
        if(path==="/products"||path==="/products/index.html")return {type:"all",path:"/products",label:"All products"};
        return routeMap.paths.get(path)||{type:"missing",path,label:"Page not found"};
    }
    // Filters stay on the current route. Repeated query parameters preserve multiple selections.
    function filterURL(route,filters,routeMap){
        const params=new URLSearchParams();
        if(route.type!=="brand")for(const brand of filters.brands)params.append("brand",brand);
        for(const value of filters.categories){
            const option=routeMap?.categoryOptions.get(value);
            if(option&&option.value!==option.category){
                if(route.type!=="category"||option.category===route.value)params.append("subcategory",route.type==="category"?option.subcategory:option.pair);
            }else if(route.type!=="category")params.append("category",value);
        }
        if(filters.search.trim())params.set("q",filters.search.trim());
        for(const tag of filters.tags)params.append("tag",tag);
        if(filters.tagMode==="all")params.set("tagMode","all");
        if(["all","out-of-stock"].includes(filters.stock))params.set("stock",filters.stock);
        return route.path+(params.size?"?"+params.toString():"");
    }
    function selected(routes,route,query){
        const p=new URLSearchParams(query);
        const valid=(name,entries)=>[...new Set(p.getAll(name).filter(v=>entries.has(v)))];
        const parents=route.type==="category"?[]:valid("category",routes.categories);
        let categories=[...new Set([
            ...parents.flatMap(parent=>[...routes.categoryOptions.values()].filter(option=>option.category===parent).map(option=>option.value)),
            ...p.getAll("subcategory").map(value=>routes.categoryPairs.get(route.type==="category"?categoryPair(route.value,value):value)).filter(Boolean).map(option=>option.value)
        ])];
        if(route.type==="category"&&!categories.length&&routes.categoryOptions.get(route.value)?.category===route.value)categories=[route.value];
        return {
            brands:route.type==="brand"?[route.value]:valid("brand",routes.brands),
            categories,
            search:p.get("q")||"",
            tags:[...new Set(p.getAll("tag").map(v=>v.trim().toLowerCase()).filter(Boolean))],
            tagMode:p.get("tagMode")==="all"?"all":"any",
            stock:["all","in-stock","out-of-stock"].includes(p.get("stock"))?p.get("stock"):"in-stock"
        };
    }
    // GitHub Pages serves physical files only. Carry dynamic routes through the real
    // catalogue document, then restore the clean address with the History API.
    const routeParameter="_catalogue_route";
    function dynamicPath(pathname){
        if(typeof pathname!=="string"||!/^\/[a-z0-9][a-z0-9-]*\/?$/i.test(pathname))return null;
        const normalized=pathname.replace(/\/$/,"").toLowerCase();
        return reserved.has(normalized.slice(1))?null:normalized;
    }
    function handoffURL(pathname,search="",hash=""){
        const clean=dynamicPath(pathname);
        if(!clean)return null;
        const params=new URLSearchParams(search);
        params.set(routeParameter,clean);
        return "/products/?"+params.toString()+hash;
    }
    function restoreRoute(pathname,search="",hash=""){
        const result={pathname,search,hash,restored:false};
        if(!/^\/products(?:\/index\.html|\/)?$/.test(pathname))return result;
        const params=new URLSearchParams(search),clean=dynamicPath(params.get(routeParameter));
        if(!clean)return result;
        params.delete(routeParameter);
        return {pathname:clean,search:params.size?"?"+params.toString():"",hash,restored:true};
    }
    return {slug,build,resolve,filterURL,selected,handoffURL,restoreRoute,categoryName,subcategoryName,categoryValue,categoryTree};
})();

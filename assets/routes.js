"use strict";
window.SPRoutes = (() => {
    const slug = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/&/g," and ").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
    const reserved = new Set(["products","admin","assets","data","fonts","tools","api","brands","categories","index","404","vercel"]);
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
        const categoryList=[...new Set((data.products||[]).map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
        for(const category of categoryList)add("category",category,category);
        return {paths,brands,categories};
    }
    function resolve(routeMap,pathname){
        const path=pathname.replace(/\/+$/,"").toLowerCase()||"/";
        if(path==="/products"||path==="/products/index.html")return {type:"all",path:"/products",label:"All products"};
        return routeMap.paths.get(path)||{type:"missing",path,label:"Page not found"};
    }
    // Filters stay on the current route. Repeated query parameters preserve multiple selections.
    function filterURL(route,filters){
        const params=new URLSearchParams();
        if(route.type!=="brand")for(const brand of filters.brands)params.append("brand",brand);
        if(route.type!=="category")for(const category of filters.categories)params.append("category",category);
        if(filters.search.trim())params.set("q",filters.search.trim());
        for(const tag of filters.tags)params.append("tag",tag);
        if(filters.tagMode==="all")params.set("tagMode","all");
        return route.path+(params.size?"?"+params.toString():"");
    }
    function selected(routes,route,query){
        const p=new URLSearchParams(query);
        const valid=(name,entries)=>[...new Set(p.getAll(name).filter(v=>entries.has(v)))];
        return {
            brands:route.type==="brand"?[route.value]:valid("brand",routes.brands),
            categories:route.type==="category"?[route.value]:valid("category",routes.categories),
            search:p.get("q")||"",
            tags:[...new Set(p.getAll("tag").map(v=>v.trim().toLowerCase()).filter(Boolean))],
            tagMode:p.get("tagMode")==="all"?"all":"any"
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
    return {slug,build,resolve,filterURL,selected,handoffURL,restoreRoute};
})();

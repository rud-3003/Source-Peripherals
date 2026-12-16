const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const routesSource=fs.readFileSync("assets/routes.js","utf8");
const utilsSource=fs.readFileSync("assets/catalogue-utils.js","utf8");
const appSource=fs.readFileSync("assets/app.js","utf8");
const data={
  business:{},brands:[{id:"id-hp",name:"HP"},{id:"id-epson",name:"Epson"},{id:"id-cp",name:"CP Plus"},{id:"reserved",name:"Products"}],
  products:[
    {id:"1",name:"HP Laptop",brand:"id-hp",category:"Laptops",images:["https://brand.example/front.jpg","https://brand.example/side.jpg"],mrp:200,ourPrice:150},
    {id:"2",name:"HP Printer",brand:"id-hp",category:"Printers"},
    {id:"3",name:"Epson Printer",brand:"id-epson",category:"Printers"},
    {id:"4",name:"Collision",brand:"id-cp",category:"HP"}
  ]
};
const routerContext=vm.createContext({URLSearchParams,window:{}});
vm.runInContext(routesSource,routerContext);
const router=routerContext.window.SPRoutes, map=router.build(data);
assert.equal(map.brands.get("id-hp").path,"/hp");
assert.equal(map.brands.get("id-cp").path,"/cp-plus");
assert.equal(map.categories.get("Printers").path,"/printers");
assert.equal(map.categories.get("HP").path,"/category-hp");
assert.equal(map.brands.get("reserved").path,"/brand-products");
assert.equal(router.resolve(map,"/hp/").value,"id-hp");
assert.equal(router.resolve(map,"/products").type,"all");
assert.equal(router.resolve(map,"/missing").type,"missing");
const categoryRoute=router.resolve(map,"/printers"),hpRoute=router.resolve(map,"/hp"),allRoute=router.resolve(map,"/products");
const plain=value=>JSON.parse(JSON.stringify(value));
const combo=router.filterURL(categoryRoute,{brands:["id-hp"],categories:["Printers"],search:"laser",tags:[],tagMode:"any"});
assert.equal(combo,"/printers?brand=id-hp&q=laser");
assert.deepEqual(plain(router.selected(map,categoryRoute,"?brand=id-hp").brands),["id-hp"]);
assert.deepEqual(plain(router.selected(map,hpRoute,"?brand=id-epson").brands),["id-hp"]);
assert.deepEqual(plain(router.selected(map,categoryRoute,"?category=Laptops").categories),["Printers"]);
const multiple=router.selected(map,allRoute,"?brand=id-hp&brand=id-epson&category=Printers&category=Laptops&tag=Wi-Fi&tag=Duplex&tag=wi-fi");
assert.deepEqual(plain(multiple),{brands:["id-hp","id-epson"],categories:["Printers","Laptops"],search:"",tags:["wi-fi","duplex"],tagMode:"any",stock:"all"});
assert.equal(router.filterURL(allRoute,multiple),"/products?brand=id-hp&brand=id-epson&category=Printers&category=Laptops&tag=wi-fi&tag=duplex");
const homeHTML=fs.readFileSync("index.html","utf8"),catalogueHTML=fs.readFileSync("products/index.html","utf8");
assert(!homeHTML.includes('id="product-grid"'));
assert(catalogueHTML.includes('id="product-grid"'));
assert(!catalogueHTML.includes('id="catalogue-brands"'));
assert(!catalogueHTML.includes('id="catalogue-categories"'));
assert(homeHTML.includes("image-declaration")&&catalogueHTML.includes("image-declaration"));
assert(!fs.readFileSync("admin/index.html","utf8").includes('name="file" type="file" multiple'));
const fallbackHTML=fs.readFileSync("404.html","utf8");
assert(fallbackHTML.includes("/assets/pages-fallback.js"));
assert.equal(router.handoffURL("/hp","?category=Printers","#enquiry"),"/products/?category=Printers&_catalogue_route=%2Fhp#enquiry");
assert.equal(router.handoffURL("/admin"),null);
assert.equal(router.handoffURL("//evil.example"),null);
assert.equal(router.handoffURL("/missing.js"),null);
const restored=router.restoreRoute("/products/","?category=Printers&_catalogue_route=%2Fhp","#enquiry");
assert.equal(restored.pathname,"/hp");assert.equal(restored.search,"?category=Printers");assert.equal(restored.hash,"#enquiry");
assert.equal(router.restoreRoute("/products/","?_catalogue_route=%2F%2Fevil.example").restored,false);
let destination;
vm.runInNewContext(fs.readFileSync("assets/pages-fallback.js","utf8"),{
    SPRoutes:router,location:{pathname:"/hp",search:"?category=Printers",hash:"#enquiry",replace:url=>destination=url}
});
assert.equal(destination,"/products/?category=Printers&_catalogue_route=%2Fhp#enquiry");
class Element {
    constructor(tag){this.tagName=tag;this.value="";this.children=[];this.attributes={};this.classList={toggle:()=>false,remove:()=>{},add:()=>{}};}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    setAttribute(name,value){this.attributes[name]=value;}
    addEventListener(name,handler){this[name]=handler;}
    querySelector(){return new Element("div");}
}
async function page(html,pathname,search="",catalogueData=data){
    const nodes=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element("div")]));
    const context=vm.createContext({URL,URLSearchParams,
      document:{getElementById:id=>nodes.get(id)||null,createElement:tag=>new Element(tag),querySelectorAll:()=>[],addEventListener:()=>{}},
      location:{pathname,search,hash:"",href:"https://example.com"+pathname,origin:"https://example.com"},
      history:{replaceState:(_state,_title,url)=>{nodes.restoredURL=url;}},
      SPCloud:{configured:true,load:async()=>({data:catalogueData})}
    });
    context.window=context;
    nodes.location=context.location;
    vm.runInContext(routesSource,context);
    vm.runInContext(utilsSource,context);
    vm.runInContext(appSource,context);
    await new Promise(resolve=>setImmediate(resolve));
    return nodes;
}
(async()=>{
  let pageNodes=await page(homeHTML,"/");
  assert.equal(pageNodes.get("brand-grid").children.find(x=>x.href==="/hp").tagName,"a");
  assert(pageNodes.get("category-grid").children.some(x=>x.href==="/printers"));
  const hpHome=pageNodes.get("brand-grid").children.find(x=>x.href==="/hp");
  hpHome.click({button:0,preventDefault(){}});
  assert.equal(pageNodes.location.href,"/products/?_catalogue_route=%2Fhp");
  assert(!pageNodes.has("product-grid"));
  for(const [path,query,count] of [["/products","",4],["/hp","",2],["/printers","",2],["/printers","?brand=id-hp",1],["/hp","?q=laptop",1],["/category-hp","",1],["/missing","",0]]){
      pageNodes=await page(catalogueHTML,path,query);
      assert.equal(pageNodes.get("product-grid").children.length,count,path+query);
      assert(!pageNodes.has("catalogue-brands"));
  }
  // Verify sorting in the rendered catalogue for every route and for search/filter results.
  const unsorted={
    ...data,
    products:[
      {id:"a",name:"Printer 10",brand:"id-hp",category:"Printers",tags:["Colour","Wi-Fi"]},
      {id:"b",name:"zebra printer",brand:"id-epson",category:"Printers",tags:["wi-fi","Duplex"]},
      {id:"c",name:"printer 2",brand:"id-hp",category:"Printers",tags:["Duplex"]},
      {id:"d",name:"Alpha Laptop",brand:"id-hp",category:"Laptops",tags:["Business"]},
      {id:"e",name:"Alpha Printer",brand:"id-epson",category:"Printers"}
    ]
  };
  const originalOrder=unsorted.products.map(p=>p.id);
  for(const [path,query,expected] of [
    ["/products","",["Alpha Laptop","Alpha Printer","printer 2","Printer 10","zebra printer"]],
    ["/hp","",["Alpha Laptop","printer 2","Printer 10"]],
    ["/epson","",["Alpha Printer","zebra printer"]],
    ["/printers","",["Alpha Printer","printer 2","Printer 10","zebra printer"]],
    ["/printers","?brand=id-hp",["printer 2","Printer 10"]],
    ["/products","?q=printer",["Alpha Printer","printer 2","Printer 10","zebra printer"]]
  ]){
    const view=await page(catalogueHTML,path,query,unsorted);
    const names=view.get("product-grid").children.map(card=>card.children[1].children.find(el=>el.tagName==="h3").textContent);
    assert.deepEqual(names,expected,path+query);
  }
  const names=view=>view.get("product-grid").children.map(card=>card.children[1].children.find(el=>el.tagName==="h3").textContent);
  const options=(view,id)=>view.get(id+"-options").children.filter(row=>row.className==="filter-option").map(row=>row.children[0]);
  const getOption=(view,id,value)=>options(view,id).find(el=>el.value===value);
  const selectOption=(view,id,value,checked=true)=>{const input=getOption(view,id,value);assert(input,"Missing option "+id+" "+value);input.checked=checked;input.change();};
  const filtered=await page(catalogueHTML,"/printers","?brand=id-hp&tag=Wi-Fi",unsorted);
  assert.equal(getOption(filtered,"tag","wi-fi").checked,true);
  assert.deepEqual(options(filtered,"tag").map(el=>el.value),["colour","duplex","wi-fi"]);
  assert.deepEqual(names(filtered),["Printer 10"]);
  const productCard=filtered.get("product-grid").children[0];
  assert.deepEqual(productCard.children[1].children.find(el=>el.className==="product-tags").children.map(el=>el.textContent),["Colour","Wi-Fi"]);
  // Tag selections are additive and do not change the category route.
  selectOption(filtered,"tag","duplex");
  assert.deepEqual(names(filtered),["printer 2","Printer 10"]);
  assert.equal(filtered.restoredURL,"/printers?brand=id-hp&tag=wi-fi&tag=duplex");
  filtered.get("tag-mode").checked=true;filtered.get("tag-mode").change();
  assert.equal(filtered.get("result-count").textContent,"0 products");
  assert.equal(filtered.restoredURL,"/printers?brand=id-hp&tag=wi-fi&tag=duplex&tagMode=all");
  // Reset clears secondary filters but keeps the category scope.
  filtered.get("reset-filters").onclick();
  assert.deepEqual(names(filtered),["Alpha Printer","printer 2","Printer 10","zebra printer"]);
  assert.equal(filtered.restoredURL,"/printers");
  const allTags=await page(catalogueHTML,"/products","?tag=wi-fi",unsorted);
  assert.deepEqual(options(allTags,"tag").map(el=>el.value),["business","colour","duplex","wi-fi"]);
  assert.equal(allTags.get("product-grid").children.length,2);
  const searchTags=await page(catalogueHTML,"/products","?q=duplex",unsorted);
  assert.equal(searchTags.get("product-grid").children.length,2);
  const incompatible=await page(catalogueHTML,"/laptops","?tag=duplex",unsorted);
  assert.equal(options(incompatible,"tag").length,1);
  assert.equal(options(incompatible,"tag")[0].checked,false);
  assert.equal(incompatible.restoredURL,"/laptops");
  assert.deepEqual(names(incompatible),["Alpha Laptop"]);
  // Multiple brands and categories can be checked independently under /products.
  const all=await page(catalogueHTML,"/products","",unsorted);
  selectOption(all,"brand","id-hp");selectOption(all,"brand","id-epson");
  selectOption(all,"category","Printers");selectOption(all,"category","Laptops");
  assert.equal(all.get("brand-summary").textContent,"2 selected");
  assert.equal(all.get("category-summary").textContent,"2 selected");
  assert.equal(all.restoredURL,"/products?brand=id-hp&brand=id-epson&category=Printers&category=Laptops");
  assert.equal(names(all).length,5);
  selectOption(all,"tag","wi-fi");selectOption(all,"tag","duplex");
  assert.deepEqual(names(all),["printer 2","Printer 10","zebra printer"]);
  assert.equal(all.restoredURL,"/products?brand=id-hp&brand=id-epson&category=Printers&category=Laptops&tag=wi-fi&tag=duplex");
  const reloaded=await page(catalogueHTML,"/products",all.restoredURL.split("?")[1],unsorted);
  assert.deepEqual(names(reloaded),names(all));
  assert.equal(getOption(reloaded,"brand","id-epson").checked,true);
  assert.equal(getOption(reloaded,"category","Laptops").checked,true);
  assert.equal(getOption(reloaded,"tag","duplex").checked,true);
  selectOption(reloaded,"brand","id-epson",false);
  selectOption(reloaded,"category","Printers",false);
  // Changing to laptops removes incompatible printer tags and keeps the brand/category selections.
  assert.deepEqual(options(reloaded,"tag").map(el=>el.value),["business"]);
  assert.equal(reloaded.get("tag-summary").textContent,"All tags");
  assert.deepEqual(names(reloaded),["Alpha Laptop"]);
  const requireAll=await page(catalogueHTML,"/products","?tag=wi-fi&tag=duplex&tagMode=all",unsorted);
  assert.deepEqual(names(requireAll),["zebra printer"]);
  // Even a conflicting URL cannot expose other brands on a dedicated brand page.
  const hp=await page(catalogueHTML,"/hp","?brand=id-epson&category=Printers&tag=duplex",unsorted);
  assert.deepEqual(options(hp,"brand").map(el=>[el.value,el.checked,el.disabled]),[["id-hp",true,true]]);
  assert.deepEqual(names(hp),["printer 2"]);
  selectOption(hp,"category","Laptops");
  assert.equal(hp.restoredURL,"/hp?category=Printers&category=Laptops&tag=duplex");
  hp.get("reset-filters").onclick();assert.equal(hp.restoredURL,"/hp");assert.deepEqual(names(hp),["Alpha Laptop","printer 2","Printer 10"]);
  const epson=await page(catalogueHTML,"/epson","?brand=id-hp&tag=wi-fi&tag=duplex",unsorted);
  assert.deepEqual(options(epson,"brand").map(el=>[el.value,el.checked,el.disabled]),[["id-epson",true,true]]);
  assert.deepEqual(options(epson,"category").map(el=>el.value),["Printers"]);
  assert(!epson.has("catalogue-categories"));
  assert(!hp.has("catalogue-categories"));
  const epsonSelected=await page(catalogueHTML,"/products/","?category=Printers&_catalogue_route=%2Fepson",unsorted);
  assert.deepEqual(names(epsonSelected),["Alpha Printer","zebra printer"]);
  const hpTag=hp.get("product-grid").children[0].children[1].children[0];
  assert.equal(hpTag.children[2].href,"/hp?category=Laptops");
  assert.deepEqual(names(epson),["zebra printer"]);
  const tagRoute=router.restoreRoute("/products/","?tag=wi-fi&tag=duplex&_catalogue_route=%2Fprinters");
  assert.equal(tagRoute.search,"?tag=wi-fi&tag=duplex");
  console.log("PASS: multi-select checkbox filters, any/all tag matching, route locks, clear filters, refresh restoration and tag search.");
  assert.deepEqual(unsorted.products.map(p=>p.id),originalOrder,"Sorting must not mutate the published product order");
  console.log("PASS: case-insensitive natural product-name sorting across all products, brands, categories, and search results.");
  pageNodes=await page(catalogueHTML,"/products/","?_catalogue_route=%2Fhp&category=Printers");
  assert.equal(pageNodes.restoredURL,"/hp?category=Printers");
  assert.equal(pageNodes.get("product-grid").children.length,1);
  console.log("PASS: GitHub Pages custom 404 handoff, restoration, valid deep links and preservation of secondary filters.");
  console.log("PASS: dynamic routes, collisions, composite filters, homepage navigation, actual product rendering, missing routes and photo URL-only form.");
})().catch(err=>{console.error(err);process.exitCode=1;});

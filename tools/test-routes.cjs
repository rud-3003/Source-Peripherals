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
const combo=router.filterURL(map,"id-hp","Printers","category","laser");
assert.equal(combo,"/printers?brand=id-hp&q=laser");
assert.equal(router.selected(map,router.resolve(map,"/printers"),"?brand=id-hp").brand,"id-hp");
assert.equal(router.selected(map,router.resolve(map,"/hp"),"?brand=id-epson").brand,"id-hp");
const homeHTML=fs.readFileSync("index.html","utf8"),catalogueHTML=fs.readFileSync("products/index.html","utf8");
assert(!homeHTML.includes('id="product-grid"'));
assert(catalogueHTML.includes('id="product-grid"'));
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
      document:{getElementById:id=>nodes.get(id)||null,createElement:tag=>new Element(tag),querySelectorAll:()=>[]},
      location:{pathname,search,hash:"",href:"https://example.com"+pathname,origin:"https://example.com"},
      history:{replaceState:(_state,_title,url)=>{nodes.restoredURL=url;}},
      SPCloud:{configured:true,load:async()=>({data:catalogueData})}
    });
    context.window=context;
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
  assert(!pageNodes.has("product-grid"));
  for(const [path,query,count] of [["/products","",4],["/hp","",2],["/printers","",2],["/printers","?brand=id-hp",1],["/hp","?q=laptop",1],["/category-hp","",1],["/missing","",0]]){
      pageNodes=await page(catalogueHTML,path,query);
      assert.equal(pageNodes.get("product-grid").children.length,count,path+query);
  }
  // Verify sorting in the rendered catalogue for every route and for search/filter results.
  const unsorted={
    ...data,
    products:[
      {id:"a",name:"Printer 10",brand:"id-hp",category:"Printers"},
      {id:"b",name:"zebra printer",brand:"id-epson",category:"Printers"},
      {id:"c",name:"printer 2",brand:"id-hp",category:"Printers"},
      {id:"d",name:"Alpha Laptop",brand:"id-hp",category:"Laptops"},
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
  assert.deepEqual(unsorted.products.map(p=>p.id),originalOrder,"Sorting must not mutate the published product order");
  console.log("PASS: case-insensitive natural product-name sorting across all products, brands, categories, and search results.");
  pageNodes=await page(catalogueHTML,"/products/","?_catalogue_route=%2Fhp&category=Printers");
  assert.equal(pageNodes.restoredURL,"/hp?category=Printers");
  assert.equal(pageNodes.get("product-grid").children.length,1);
  console.log("PASS: GitHub Pages custom 404 handoff, restoration, valid deep links and preservation of secondary filters.");
  console.log("PASS: dynamic routes, collisions, composite filters, homepage navigation, actual product rendering, missing routes and photo URL-only form.");
})().catch(err=>{console.error(err);process.exitCode=1;});

"use strict";
// A direct visit or refresh of /brand or /category reaches GitHub Pages' custom 404.
const target=SPRoutes.handoffURL(location.pathname,location.search,location.hash);
if(target)location.replace(target);

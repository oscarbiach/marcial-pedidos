(() => {
 'use strict';
 const esPan=n=>/\bpan(?:es)?\b/i.test(String(n).normalize('NFD').replace(/[\u0300-\u036f]/g,''));
 const normalizar=n=>String(n||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const sector=n=>{const t=normalizar(n);if(esPan(t))return 'panes';if(/\bpapas?\b/.test(t))return 'freezer';if(/\b(aceitunas?|aderezos?|mayonesa|ketchup|mostaza|barbacoa|alioli|pickles?|aceites?|condimentos?|oregano|pimienta|pimenton|comino|provenzal|curry|canela|laurel|romero|tomillo|nuez moscada|aji molido|morron|morrones|ddl|harina|variegato)\b|salsa golf|dulce de leche|pistacho.*pelado|frutilla.*sembrar|tomate.*(?:triturado|perita)/.test(t))return 'deposito';return 'camara';};
 window.MarcialSectoresStock = { normalizar, sector };
})();

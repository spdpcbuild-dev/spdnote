// Shared palette for browser and server. Existing six IDs are unchanged.
export const NOTEBOOK_COLORS=Object.freeze({
 yellow:{hex:'#EAB308',label:'Żółty'},
 orange:{hex:'#F97316',label:'Pomarańczowy'},
 red:{hex:'#EF4444',label:'Czerwony'},
 rose:{hex:'#F43F5E',label:'Malinowy'},
 pink:{hex:'#EC4899',label:'Różowy'},
 violet:{hex:'#A855F7',label:'Fioletowy'},
 indigo:{hex:'#6366F1',label:'Indygo'},
 blue:{hex:'#3B82F6',label:'Niebieski'},
 sky:{hex:'#0EA5E9',label:'Błękitny'},
 cyan:{hex:'#06B6D4',label:'Cyjan'},
 teal:{hex:'#14B8A6',label:'Turkusowy'},
 green:{hex:'#22C55E',label:'Zielony'},
 lime:{hex:'#84CC16',label:'Limonkowy'},
 brown:{hex:'#A16207',label:'Brązowy'},
 slate:{hex:'#64748B',label:'Stalowy'},
 gray:{hex:'#A3A3A3',label:'Szary'}
});
export function normalizeNotebookColor(value){
 if(typeof value!=='string')return null;
 if(Object.hasOwn(NOTEBOOK_COLORS,value))return value;
 return value.length===7&&/^#[0-9a-f]{6}$/i.test(value)?value.toUpperCase():null;
}
export function notebookColorHex(value){
 const normalized=normalizeNotebookColor(value);
 return normalized&&Object.hasOwn(NOTEBOOK_COLORS,normalized)?NOTEBOOK_COLORS[normalized].hex:normalized||NOTEBOOK_COLORS.blue.hex;
}

// Millimetres. Y goes down, positive Z points toward the initial camera.
export const {PI,sin,cos,sqrt,exp,abs,max,min,hypot,pow,floor,round}=Math
export const sat=(a:number,l=0,h=1)=>max(l,min(h,a))
export const mix=(a:number,b:number,t:number)=>a+t*(b-a)
export const ease=(a:number,b:number,x:number)=>{const u=sat((x-a)/(b-a));return u*u*(3-2*u)}
export const g=(v:number,s:number)=>exp(-v*v/(s*s))
export function rng(seed:number){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/4294967296}}
export type V=[number,number,number]
export function unit(x:number,y:number,z:number):V{const r=1/(hypot(x,y,z)||1);return [x*r,y*r,z*r]}
export const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export function camera(yaw:number,pitch:number){
 const a=cos(yaw),b=sin(yaw),c=cos(pitch),d=sin(pitch)
 return {right:[a,0,-b] as V,down:[b*d,c,a*d] as V,view:[b*c,-d,a*c] as V}
}
export const shades=[
 ['Оникс',30,26,27],['Эспрессо',68,41,33],['Каштан',115,64,39],['Янтарь',151,87,48],['Медь',180,66,29],['Песочный',187,139,92],['Блонд',220,188,144],['Серебро',190,187,190],['Розовое золото',176,97,96]
] as const
// Dyes of the colour brush. The last swatch in the palette washes the dye out.
export const dyes=[
 ['Платина',238,216,182],['Мёд',208,150,86],['Медь',200,78,34],['Вишня',142,20,38],['Роза',234,112,152],
 ['Лаванда',150,108,206],['Синий',44,90,194],['Бирюза',36,164,160],['Тёмный',36,24,22]
] as const
export const lights=[
 ['Ателье',-0.84,-0.73,.72,1.0],['Утро',.9,-.35,.86,1.14],['Контур',-.55,-.36,-.94,1.24]
] as const
export const levels=[
 {name:'Лёгкий',g:360,f:32,s:1.24},{name:'Высокий',g:1008,f:40,s:1.52},
 {name:'Ультра',g:1296,f:56,s:1.85},{name:'Кино',g:1800,f:68,s:2.2}
]
export const N=64

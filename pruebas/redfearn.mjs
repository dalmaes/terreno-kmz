// Tercera referencia: serie de Redfearn/Snyder (TM), WGS84, k0=0.9996
const a=6378137,f=1/298.257223563,e2=f*(2-f),ep2=e2/(1-e2),k0=0.9996
function tm(latD,lonD,lon0D){
  const p=latD*Math.PI/180,dl=(lonD-lon0D)*Math.PI/180
  const s=Math.sin(p),c=Math.cos(p),t=Math.tan(p)
  const N=a/Math.sqrt(1-e2*s*s),T=t*t,C=ep2*c*c,A=dl*c
  const M=a*((1-e2/4-3*e2**2/64-5*e2**3/256)*p-(3*e2/8+3*e2**2/32+45*e2**3/1024)*Math.sin(2*p)+(15*e2**2/256+45*e2**3/1024)*Math.sin(4*p)-(35*e2**3/3072)*Math.sin(6*p))
  const E=500000+k0*N*(A+(1-T+C)*A**3/6+(5-18*T+T*T+72*C-58*ep2)*A**5/120)
  const Nn=10000000+k0*(M+N*t*(A*A/2+(5-T+9*C+4*C*C)*A**4/24+(61-58*T+T*T+600*C-330*ep2)*A**6/720))
  return [E,Nn]
}
console.log('Santiago',tm(-33.4489,-70.6693,-69))
console.log('-69.5',tm(-33.4489,-69.5,-69))

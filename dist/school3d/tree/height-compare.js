export function heightComparison({reference,steps,length,eye,confirmed,level,calibrated}){
 if(![reference,steps,length,eye].every(v=>typeof v==='number'&&Number.isFinite(v))||reference<=eye||reference>100||steps<=0||steps>100||length<=0||length>3||eye<=0||eye>3||!confirmed||!level||!calibrated)return null;
 const measured=steps*length+eye,difference=measured-reference;
 return {measured,difference,percent:difference/reference*100};
}

export function createKickoffGate(): {
  request(key: string,ready:boolean,original:()=>void,now:number): "ignored"|"entrance"|"direct";
  commit(now:number): boolean;
  cancel():void;
};

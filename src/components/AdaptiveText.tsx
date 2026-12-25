import {createContext, useContext, useEffect, useState, type ReactNode} from 'react';
import {DeviceEventEmitter, PixelRatio, StyleSheet, Text, useWindowDimensions, type TextProps} from 'react-native';

const Scale = createContext<number | null>(null);
export function FontScaleProvider({children}: {children: ReactNode}) {
  const [scale,setScale] = useState<number|null>(null);
  useEffect(()=>{
    const initial = PixelRatio.getFontScale();
    const listener=DeviceEventEmitter.addListener('WalleafFontScale',(next:number)=>setScale(next===initial?null:next));
    return ()=>listener.remove();
  },[]);
  return <Scale.Provider value={scale}>{children}</Scale.Provider>;
}

export function useDisplayScale(){
  const {fontScale}=useWindowDimensions();
  return useContext(Scale) ?? fontScale;
}

// Fabric can reuse a label's old measurements when Android changes scale in place.
// Recompute the text only, without remounting controlled inputs or the form.
export function AdaptiveText(props:TextProps){
  const scale = useContext(Scale);
  if (scale == null || props.allowFontScaling===false) return <Text {...props}/>;
  const style=StyleSheet.flatten(props.style);
  const factor=Math.min(scale,props.maxFontSizeMultiplier || scale);
  const size=style?.fontSize ?? 14;
  return <Text {...props} key={scale} allowFontScaling={false} style={[props.style,{
    fontSize:PixelRatio.roundToNearestPixel(size*factor),
    ...(style?.lineHeight ? {lineHeight:Math.ceil(style.lineHeight*factor)} : {}),
  }]}/>;
}

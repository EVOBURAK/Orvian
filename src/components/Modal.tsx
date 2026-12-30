import { useEffect } from 'react';
import { Modal as NativeModal, Platform, type ModalProps } from 'react-native';
import { AccountGateHost } from './account/AccountGate';
import { closeGateCard } from './account/GateCard';
import { PlusGateHost } from './account/PlusGate';
import { AppAlertHost, closeAppAlert } from './AppAlert';
import { closeDiscoveryMoment } from './discovery/backClose';
import { NoticeHost } from './NoticeHost';

let open = 0;
/** Ekranda açık bir pencere var mı? Sallama gibi genel hareketler üstüne ikinci pencere açmaz (iOS bunu zaten gösteremez). */
export const hasOpenModal = () => open > 0;

/**
 * React Native penceresinin aynısı; yalnız açık olduğu sürece sayılır, hesap ve Plus kartları, onay soruları gerektiğinde içinde açılır.
 * Uygulamadaki bütün pencereler bunu kullanır.
 */
export function Modal({ children, onRequestClose, ...props }: ModalProps) {
  const visible = props.visible !== false;
  const leave = () => onRequestClose?.({} as Parameters<NonNullable<ModalProps['onRequestClose']>>[0]);
  useEffect(() => {
    if (!visible) return;
    open += 1;
    return () => { open -= 1; };
  }, [visible]);
  // Geri tuşu önce onay sorusunu, sonra hesap kartını kapatır. iOS'ta pencere parmakla zaten kapanmış olur, durum her zaman bildirilir.
  return <NativeModal {...props} onRequestClose={(event) => { if (Platform.OS === 'ios' || !(closeAppAlert() || closeGateCard() || closeDiscoveryMoment())) onRequestClose?.(event); }}>
    {children}
    {visible ? <><AccountGateHost /><PlusGateHost /><AppAlertHost /><NoticeHost leave={leave} /></> : null}
  </NativeModal>;
}

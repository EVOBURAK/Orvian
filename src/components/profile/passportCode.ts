/** Pasaportların altındaki iki satırlık makine yazısı: 36'şar harf. Latin harfi olmayan adlarda kullanıcı adı yazılır. */
export function passportCode({ name, handle, visits, provinces }: { name: string; handle?: string; visits: number; provinces: readonly unknown[] }) {
  const plain = (text: string) => text.replace(/[ıİ]/g, 'I').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<|<$/g, '');
  const line = (text: string) => text.slice(0, 36).padEnd(36, '<');
  return line('P<ORV' + (plain(name) || plain(handle ?? '') || 'ORVIAN')) + '\n'
    + line('ORVIAN<' + String(visits).padStart(4, '0') + '<' + String(provinces.length).padStart(2, '0') + 'TR81');
}

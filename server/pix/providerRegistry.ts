import type { PixProviderId } from '../../src/pix/types.ts';
import { BacenPixProvider } from './adapters/bacenPixAdapter.ts';
import { MercadoPagoPixProvider } from './adapters/mercadoPagoAdapter.ts';
import { StaticBrCodeProvider } from './adapters/staticBrCodeAdapter.ts';
import type { PixPaymentProvider } from './providerInterface.ts';

const PROVIDERS: Record<PixProviderId, PixPaymentProvider> = {
  mercadopago: new MercadoPagoPixProvider(),
  efi: new BacenPixProvider('efi'),
  inter: new BacenPixProvider('inter'),
  bb: new BacenPixProvider('bb'),
  sicoob: new BacenPixProvider('sicoob'),
  sicredi: new BacenPixProvider('sicredi'),
  brcode_estatico: new StaticBrCodeProvider(),
};

export function getPixProvider(providerId: PixProviderId): PixPaymentProvider {
  const provider = PROVIDERS[providerId];
  if (!provider) {
    throw new Error(`Provedor Pix não suportado: ${providerId}`);
  }
  return provider;
}

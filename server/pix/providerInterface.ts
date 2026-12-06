import type { PixChargeStatus, PixFlowType, PixProviderId } from '../../src/pix/types.ts';

export type DecryptedProviderCredentials =
  | {
      provedor: 'mercadopago';
      accessToken: string;
      refreshToken?: string;
      tokenExpiresAtIso?: string;
      externalUserId?: string;
      webhookSecret?: string;
      sandbox?: boolean;
    }
  | {
      provedor: 'efi' | 'inter' | 'bb' | 'sicoob' | 'sicredi';
      clientId: string;
      clientSecret: string;
      chavePix: string;
      certPem?: string;
      keyPem?: string;
      certExpiresAtIso?: string;
      developerAppKey?: string;
      sandbox?: boolean;
    }
  | {
      provedor: 'brcode_estatico';
      chavePix: string;
      nomeRecebedor: string;
      cidadeRecebedora: string;
    };

export interface CreatePixChargeParams {
  identificadorInterno: string;
  fluxo: PixFlowType;
  valorCentavos: number;
  descricao: string;
  expiracaoSegundos: number;
  pagadorEmail?: string;
  pagadorNome?: string;
  notificationUrl?: string;
  credentials: DecryptedProviderCredentials;
}

export interface CreatePixChargeResult {
  idExterno: string;
  txid: string;
  status: PixChargeStatus;
  automatico: boolean;
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl: string;
  expiraEmIso: string;
  updatedCredentials?: DecryptedProviderCredentials;
}

export interface ConsultPixChargeResult {
  idExterno: string;
  status: PixChargeStatus;
  valorPagoCentavos: number | null;
  pagoEmIso: string | null;
  externalReference?: string;
  updatedCredentials?: DecryptedProviderCredentials;
}

export interface WebhookIncomingRequest {
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, unknown>;
  body: unknown;
}

export interface NormalizedWebhookNotification {
  eventId: string;
  dedupeKey: string;
  idExterno: string;
  action: string;
  assinaturaValida: boolean;
  rejectionReason?: string;
}

export interface ProviderConnectionTestResult {
  ok: boolean;
  message: string;
  externalAccountLabel?: string;
  updatedCredentials?: DecryptedProviderCredentials;
}

export interface PixPaymentProvider {
  readonly providerId: PixProviderId;
  readonly supportsAutoConfirmation: boolean;
  criarCobrancaPix(params: CreatePixChargeParams): Promise<CreatePixChargeResult>;
  consultarCobranca(
    idExterno: string,
    credentials: DecryptedProviderCredentials,
  ): Promise<ConsultPixChargeResult>;
  tratarWebhook(
    requisicao: WebhookIncomingRequest,
    webhookSecret?: string,
  ): Promise<NormalizedWebhookNotification | null>;
  testarConexao(credentials: DecryptedProviderCredentials): Promise<ProviderConnectionTestResult>;
}

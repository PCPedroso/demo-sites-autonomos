import QRCode from 'qrcode';
import { buildStaticPixBrCode, sanitizeBrCodeTxid } from '../../../src/pix/brCode.ts';
import type {
  ConsultPixChargeResult,
  CreatePixChargeParams,
  CreatePixChargeResult,
  DecryptedProviderCredentials,
  NormalizedWebhookNotification,
  PixPaymentProvider,
  ProviderConnectionTestResult,
  WebhookIncomingRequest,
} from '../providerInterface.ts';

export class StaticBrCodeProvider implements PixPaymentProvider {
  readonly providerId = 'brcode_estatico' as const;
  readonly supportsAutoConfirmation = false;

  async criarCobrancaPix(params: CreatePixChargeParams): Promise<CreatePixChargeResult> {
    if (params.credentials.provedor !== 'brcode_estatico') {
      throw new Error('Credenciais incompatíveis com o adaptador BR Code Estático.');
    }

    const txid = sanitizeBrCodeTxid(params.identificadorInterno);
    const brCode = buildStaticPixBrCode({
      pixKey: params.credentials.chavePix,
      merchantName: params.credentials.nomeRecebedor,
      merchantCity: params.credentials.cidadeRecebedora,
      amountCents: params.valorCentavos,
      txid,
      description: params.descricao,
    });

    const qrCodeBase64 = await QRCode.toDataURL(brCode, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
    });

    const expiraEmIso = new Date(
      Date.now() + Math.max(300, params.expiracaoSegundos) * 1000,
    ).toISOString();

    return {
      idExterno: `static_${txid}`,
      txid,
      status: 'pendente',
      automatico: false,
      qrCode: brCode,
      qrCodeBase64,
      ticketUrl: '',
      expiraEmIso,
    };
  }

  async consultarCobranca(
    idExterno: string,
    _credentials: DecryptedProviderCredentials,
  ): Promise<ConsultPixChargeResult> {
    return {
      idExterno,
      status: 'pendente',
      valorPagoCentavos: null,
      pagoEmIso: null,
    };
  }

  async tratarWebhook(
    _requisicao: WebhookIncomingRequest,
  ): Promise<NormalizedWebhookNotification | null> {
    return null;
  }

  async testarConexao(
    credentials: DecryptedProviderCredentials,
  ): Promise<ProviderConnectionTestResult> {
    if (credentials.provedor !== 'brcode_estatico') {
      return { ok: false, message: 'Credenciais inválidas para BR Code Estático.' };
    }
    try {
      const sample = buildStaticPixBrCode({
        pixKey: credentials.chavePix,
        merchantName: credentials.nomeRecebedor,
        merchantCity: credentials.cidadeRecebedora,
        amountCents: 100,
        txid: 'TESTEPIX',
      });
      return {
        ok: sample.length > 20,
        message: 'Chave Pix validada e BR Code gerado com CRC16 válido (confirmação manual).',
        externalAccountLabel: credentials.nomeRecebedor,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Chave Pix ou dados inválidos.',
      };
    }
  }
}

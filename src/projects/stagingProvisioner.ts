import fs from 'node:fs';
import path from 'node:path';
import {
  sanitizeProjectBriefing,
  sanitizeStagingSlug,
  type ProjectBriefingInput,
} from './projectBriefing.ts';
import { hydrateStagingHtmlWithBriefing } from './stagingHydrator.ts';
import {
  injectClientPartnerWidget,
  resolveSiteReferralCode,
} from './clientReferralWidget.ts';

const PILOT_TEMPLATE_SLUG = 'eng-marcelo-tavares';
const STAGING_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface ProvisionStagingOptions {
  clientesRoot: string;
  stagingSlug: string;
  briefing?: Partial<ProjectBriefingInput> | null;
  partnerReferralCode?: string;
}

export interface ProvisionStagingResult {
  slug: string;
  dirPath: string;
  indexPath: string;
  created: boolean;
  updatedFiles: string[];
}

export function resolveSafeStagingDirectory(clientesRoot: string, rawSlug: string): string | null {
  const slug = sanitizeStagingSlug(rawSlug);
  if (!slug || slug.length > 80 || !STAGING_SLUG_RE.test(slug)) {
    return null;
  }
  const root = path.resolve(clientesRoot);
  const resolved = path.resolve(root, slug);
  if (!resolved.startsWith(root + path.sep)) {
    return null;
  }
  return resolved;
}

export async function provisionStagingDirectory(
  options: ProvisionStagingOptions,
): Promise<ProvisionStagingResult> {
  const slug = sanitizeStagingSlug(options.stagingSlug);
  const dirPath = resolveSafeStagingDirectory(options.clientesRoot, slug);
  if (!slug || !dirPath) {
    throw new Error('Slug da pasta de homologação inválido. Use letras minúsculas, números e hífen.');
  }

  const root = path.resolve(options.clientesRoot);
  const pilotIndexPath = path.resolve(root, PILOT_TEMPLATE_SLUG, 'index.html');
  if (!fs.existsSync(pilotIndexPath)) {
    throw new Error('Template base de homologação não encontrado em clientes/eng-marcelo-tavares/.');
  }

  const indexPath = path.join(dirPath, 'index.html');
  const briefingPath = path.join(dirPath, 'briefing.json');
  const packagePath = path.join(dirPath, 'package.json');

  const alreadyExists = fs.existsSync(dirPath);
  const updatedFiles: string[] = [];

  await fs.promises.mkdir(dirPath, { recursive: true });

  // Preserve the curated pilot files inside clientes/eng-marcelo-tavares/
  // because it acts as the canonical base template and is hydrated dynamically per request.
  const isPilotDir = slug === PILOT_TEMPLATE_SLUG;

  if (!isPilotDir || !fs.existsSync(indexPath)) {
    const templateHtml = await fs.promises.readFile(pilotIndexPath, 'utf-8');
    const cleanBriefing = options.briefing
      ? sanitizeProjectBriefing({ ...options.briefing, stagingSlug: slug })
      : null;
    const htmlOut = cleanBriefing
      ? hydrateStagingHtmlWithBriefing(templateHtml, cleanBriefing, {
          partnerReferralCode: options.partnerReferralCode,
        })
      : injectClientPartnerWidget(templateHtml, {
          referralCode: resolveSiteReferralCode({ stagingSlug: slug }, options.partnerReferralCode),
          ownerDisplayName: 'Parceiro',
        });
    await fs.promises.writeFile(indexPath, htmlOut, 'utf-8');
    updatedFiles.push('index.html');
  }

  if ((!isPilotDir || !fs.existsSync(briefingPath)) && options.briefing) {
    const cleanBriefing = sanitizeProjectBriefing({
      ...options.briefing,
      stagingSlug: slug,
    });
    await fs.promises.writeFile(
      briefingPath,
      `${JSON.stringify(cleanBriefing, null, 2)}\n`,
      'utf-8',
    );
    updatedFiles.push('briefing.json');
  }

  if (!fs.existsSync(packagePath)) {
    const pkgJson = {
      name: `${slug}-site`,
      private: true,
      version: '1.0.0',
      type: 'module',
      scripts: {
        dev: 'vite --port 3000 --host',
        build: 'vite build',
        preview: 'vite preview --port 3000 --host',
      },
      devDependencies: {
        vite: '^6.0.0',
      },
    };
    await fs.promises.writeFile(packagePath, `${JSON.stringify(pkgJson, null, 2)}\n`, 'utf-8');
    updatedFiles.push('package.json');
  }

  return {
    slug,
    dirPath,
    indexPath,
    created: !alreadyExists,
    updatedFiles,
  };
}

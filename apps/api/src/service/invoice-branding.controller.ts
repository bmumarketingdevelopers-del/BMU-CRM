// v27: signature and company seal for invoices (Founders upload; every signed-in person can see the images).
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';
import { INVOICE_BRANDING_KINDS, type InvoiceBrandingKind, type Me } from '@bmu/shared';
import { ClientIp, CurrentUser } from '../common/decorators.js';
import { opsUpload, type OpsUpload } from '../ops-actions/ops-util.js';
import { InvoiceBrandingService } from './invoice-branding.service.js';
import { CmSigningService } from './cm-signing.service.js';
import { InvoiceSigningService } from './invoice-signing.service.js';
import { AuditService } from '../audit/audit.service.js';
import { EmailService, emailSharedDocument, sharedPdf, sharePdfUpload, type SharePdf } from './email.service.js';
import { ServiceBillingService } from './service-billing.service.js';
import type { ServiceTaxInvoice } from '@bmu/shared';

/** Hari, 9 Dec: only a final invoice is shared (never a draft, a cancelled one, or one still waiting for its signature). */
const assertShareable = (t: ServiceTaxInvoice) => {
  if (t.status === 'draft') throw new BadRequestException('Finalize the invoice first: a draft is not shared');
  if (t.status === 'void') throw new BadRequestException('This invoice was cancelled');
  if (t.signing.held) throw new BadRequestException('Sign the invoice first: it is shared once the seal and signature are on it');
};

const kindOf = (k: string): InvoiceBrandingKind => {
  if (!(INVOICE_BRANDING_KINDS as readonly string[]).includes(k)) throw new BadRequestException('Use signature or seal');
  return k as InvoiceBrandingKind;
};

@Controller()
export class InvoiceBrandingController {
  constructor(
    private readonly branding: InvoiceBrandingService,
    private readonly signing: InvoiceSigningService,
    private readonly cm: CmSigningService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    private readonly billing: ServiceBillingService,
  ) {}

  /**
   * Hari, 9 Dec: Share > "Email from BMU Hub" for an invoice: the team (the same people who can open it on the
   * Invoices page) or the client (their own final invoice). The PDF is made in the browser and attached.
   */
  @Post('finance/cm/invoices/:id/share-email')
  @HttpCode(200)
  @UseInterceptors(sharePdfUpload)
  async teamShareEmail(@CurrentUser() me: Me, @Param('id') id: string, @Body() body: unknown, @UploadedFile() file: SharePdf | undefined, @ClientIp() ip?: string) {
    return this.shareInvoice(me, await this.cm.taxInvoice(me, id), body, file, ip);
  }

  @Post('service/client/invoices/:id/share-email')
  @HttpCode(200)
  @UseInterceptors(sharePdfUpload)
  async clientShareEmail(@CurrentUser() me: Me, @Param('id') id: string, @Body() body: unknown, @UploadedFile() file: SharePdf | undefined, @ClientIp() ip?: string) {
    return this.shareInvoice(me, await this.billing.clientTaxInvoice(me, id), body, file, ip);
  }

  private async shareInvoice(me: Me, t: ServiceTaxInvoice, body: unknown, file: SharePdf | undefined, ip?: string) {
    assertShareable(t);
    const what = `${t.title} ${t.number}`;
    const r = await emailSharedDocument(this.email, me, { body, what, fileName: `${what}.pdf`, contentType: 'application/pdf', bytes: await sharedPdf(file), entity: 'Invoice', entityId: t.id });
    await this.audit.log(me, 'invoice.shared_by_email', 'Invoice', t.id, undefined, { to: r.to }, ip);
    return r;
  }

  // v29: a Client Manager's own signature and signing password, and their clients' invoices.
  @Get('finance/my-signing')
  mySigning(@CurrentUser() me: Me) {
    return this.cm.view(me);
  }

  @Post('finance/my-signing/signature')
  @HttpCode(200)
  @UseInterceptors(opsUpload)
  mySignature(@CurrentUser() me: Me, @UploadedFile() file: OpsUpload | undefined, @ClientIp() ip?: string) {
    return this.cm.uploadSignature(me, file, ip);
  }

  @Delete('finance/my-signing/signature')
  removeMySignature(@CurrentUser() me: Me, @ClientIp() ip?: string) {
    return this.cm.removeSignature(me, ip);
  }

  @Put('finance/my-signing/password')
  mySigningPassword(@CurrentUser() me: Me, @Body() body: unknown, @ClientIp() ip?: string) {
    return this.cm.setPassword(me, body, ip);
  }

  @Get('finance/cm/invoices')
  cmInvoices(@CurrentUser() me: Me) {
    return this.cm.invoices(me);
  }

  @Get('finance/cm/invoices/:id/tax-invoice')
  cmTaxInvoice(@CurrentUser() me: Me, @Param('id') id: string) {
    return this.cm.taxInvoice(me, id);
  }

  /** A signature or seal image printed on a signed invoice (declared before :kind). */
  @Get('invoice-branding/file/:fileId')
  signingFile(@CurrentUser() me: Me, @Param('fileId') fileId: string, @Res() res: Response) {
    return this.cm.file(me, fileId, res);
  }

  /** v28: add the seal and signature to an invoice with the signing password (a held invoice is then sent). */
  @Post('finance/invoices/:id/sign')
  @HttpCode(200)
  sign(@CurrentUser() me: Me, @Param('id') id: string, @Body() body: unknown, @ClientIp() ip?: string) {
    return this.signing.sign(me, id, body, ip);
  }

  @Get('finance/invoice-branding')
  view(@CurrentUser() me: Me) {
    return this.branding.view(me);
  }

  @Put('finance/invoice-branding')
  save(@CurrentUser() me: Me, @Body() body: unknown, @ClientIp() ip?: string) {
    return this.branding.save(me, body, ip);
  }

  // v28: the signing password and the "require signature" rule (declared before :kind so they are not read as a kind).
  @Put('finance/invoice-branding/password')
  password(@CurrentUser() me: Me, @Body() body: unknown, @ClientIp() ip?: string) {
    return this.branding.setPassword(me, body, ip);
  }

  @Put('finance/invoice-branding/rule')
  rule(@CurrentUser() me: Me, @Body() body: unknown, @ClientIp() ip?: string) {
    return this.branding.setRule(me, body, ip);
  }

  @Post('finance/invoice-branding/:kind')
  @HttpCode(200)
  @UseInterceptors(opsUpload)
  upload(@CurrentUser() me: Me, @Param('kind') kind: string, @UploadedFile() file: OpsUpload | undefined, @ClientIp() ip?: string) {
    return this.branding.upload(me, kindOf(kind), file, ip);
  }

  @Delete('finance/invoice-branding/:kind')
  remove(@CurrentUser() me: Me, @Param('kind') kind: string, @ClientIp() ip?: string) {
    return this.branding.remove(me, kindOf(kind), ip);
  }

  @Get('invoice-branding/:kind')
  image(@CurrentUser() me: Me, @Param('kind') kind: string, @Res() res: Response) {
    return this.branding.image(me, kindOf(kind), res);
  }
}

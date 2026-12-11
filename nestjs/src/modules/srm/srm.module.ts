import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SrmController } from './srm.controller';
import { SourcingController } from './sourcing.controller';
import { FulfillmentController } from './fulfillment.controller';
import { DashboardController } from './dashboard.controller';
import { EvaluationController } from './evaluation.controller';
import { FinanceController } from './finance.controller';
import { InventoryController } from './inventory.controller';
import { PlanController } from './plan.controller';
import { AuctionController } from './auction.controller';
import { FlowController } from './flow.controller';
import { AttachmentController } from './attachment.controller';
import { SupplierPortalController } from './supplier-portal.controller';
import { SearchController } from './search.controller';
import { WorkbenchController } from './workbench.controller';
import { PlatformController } from './platform.controller';
import { SupplierOnboardingController } from './supplier-onboarding.controller';
import { InspectionController } from './inspection.controller';
import { AsnController } from './asn.controller';
import { WarehouseController } from './warehouse.controller';
import { FrameworkController } from './framework.controller';
import { RequestMergeController } from './request-merge.controller';
import { ContractLifecycleController } from './contract-lifecycle.controller';
import { SupplierRiskController } from './supplier-risk.controller';
import { InvoiceOcrController } from './invoice-ocr.controller';
import { SupplierCollabController } from './supplier-collab.controller';
import { MobileController } from './mobile.controller';
import { AnalyticsController } from './analytics.controller';
import { DashboardService } from './dashboard.service';
import { EvaluationService } from './evaluation.service';
import { SupplierService } from './supplier.service';
import { MaterialService } from './material.service';
import { PurchaseRequestService } from './purchase-request.service';
import { InquiryService } from './inquiry.service';
import { ContractService } from './contract.service';
import { OrderService } from './order.service';
import { ReceiptService } from './receipt.service';
import { SrmDictService } from './srm-dict.service';
import { FinanceService } from './finance.service';
import { InventoryService } from './inventory.service';
import { ReturnService } from './return.service';
import { PlanService } from './plan.service';
import { SavingService } from './saving.service';
import { PriceRuleService } from './price-rule.service';
import { AuctionService } from './auction.service';
import { ChangeService } from './change.service';
import { FlowEngineService } from './flow-engine.service';
import { AttachmentService } from './attachment.service';
import { SupplierPortalService } from './supplier-portal.service';
import { SearchService } from './search.service';
import { ScheduleService } from './schedule.service';
import { WorkbenchService } from './workbench.service';
import { TimelineService } from './timeline.service';
import { FeatureFlagService } from './feature-flag.service';
import { NotificationChannelService } from './notification-channel.service';
import { ImportExportService } from './import-export.service';
import { DashboardPreferenceService } from './dashboard-preference.service';
import { CurrencyService } from './currency.service';
import { PushService } from './push.service';
import { MentionService } from './mention.service';
import { AiAlertService } from './ai-alert.service';
import { ScanService } from './scan.service';
import { SubmitGuardService } from './submit-guard.service';
import { SupplierOnboardingService } from './supplier-onboarding.service';
import { InspectionService } from './inspection.service';
import { AsnService } from './asn.service';
import { WarehouseService } from './warehouse.service';
import { FrameworkService } from './framework.service';
import { RequestMergeService } from './request-merge.service';
import { ContractLifecycleService } from './contract-lifecycle.service';
import { SupplierRiskService } from './supplier-risk.service';
import { InvoiceOcrService } from './invoice-ocr.service';
import { SupplierCollabService } from './supplier-collab.service';
import { MobileService } from './mobile.service';
import { AnalyticsService } from './analytics.service';
import { NoGeneratorService } from '../../common/no-generator.service';
import { DataScopeService } from '../../common/data-scope';
import { SysUser } from '../system/entities/sys-user.entity';
import { SysRole } from '../system/entities/sys-role.entity';
import { SysUserRole } from '../system/entities/sys-user-role.entity';
import { SysRoleMenu } from '../system/entities/sys-role-menu.entity';

import { SrmSupplier } from './entities/srm-supplier.entity';
import { SrmSupplierQualification } from './entities/srm-supplier-qualification.entity';
import { SrmMaterial } from './entities/srm-material.entity';
import { SrmMaterialCategory } from './entities/srm-material-category.entity';
import { SrmPriceBook } from './entities/srm-price-book.entity';
import { SrmPurchaseRequest } from './entities/srm-purchase-request.entity';
import { SrmPurchaseRequestItem } from './entities/srm-purchase-request-item.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmInquiryItem } from './entities/srm-inquiry-item.entity';
import { SrmInquiryInvite } from './entities/srm-inquiry-invite.entity';
import { SrmQuote } from './entities/srm-quote.entity';
import { SrmQuoteItem } from './entities/srm-quote-item.entity';
import { SrmContract } from './entities/srm-contract.entity';
import { SrmContractFile } from './entities/srm-contract-file.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmPurchaseOrderItem } from './entities/srm-purchase-order-item.entity';
import { SrmReceipt } from './entities/srm-receipt.entity';
import { SrmReceiptItem } from './entities/srm-receipt-item.entity';
import { SrmSupplierEvaluation } from '../system/entities/srm-supplier-evaluation.entity';

// —— 扩展业务实体 ——
import { SrmAttachment } from './entities/srm-attachment.entity';
import { SrmInventory } from './entities/srm-inventory.entity';
import { SrmInventoryTxn } from './entities/srm-inventory-txn.entity';
import { SrmReturn } from './entities/srm-return.entity';
import { SrmReturnItem } from './entities/srm-return-item.entity';
import { SrmQualityIssue } from './entities/srm-quality-issue.entity';
import { SrmInvoice } from './entities/srm-invoice.entity';
import { SrmPayment } from './entities/srm-payment.entity';
import { SrmReconciliation } from './entities/srm-reconciliation.entity';
import { SrmReconciliationItem } from './entities/srm-reconciliation-item.entity';
import { SrmThreeMatch } from './entities/srm-three-match.entity';
import { SrmPurchasePlan } from './entities/srm-purchase-plan.entity';
import { SrmBudget } from './entities/srm-budget.entity';
import { SrmQuoteRound } from './entities/srm-quote-round.entity';
import { SrmAuction } from './entities/srm-auction.entity';
import { SrmAuctionBid } from './entities/srm-auction-bid.entity';
import { SrmContractChange } from './entities/srm-contract-change.entity';
import { SrmOrderChange } from './entities/srm-order-change.entity';
import { SrmFlowDefinition } from './entities/srm-flow-definition.entity';
import { SrmFlowNode } from './entities/srm-flow-node.entity';
import { SrmFlowInstance } from './entities/srm-flow-instance.entity';
import { SrmFlowTask } from './entities/srm-flow-task.entity';
import { SrmPriceRule } from './entities/srm-price-rule.entity';
import { SrmIdempotency } from './entities/srm-idempotency.entity';
import { SrmSupplierAccount } from './entities/srm-supplier-account.entity';
import { SrmTenant } from './entities/srm-tenant.entity';
import { SrmTenantUser } from './entities/srm-tenant-user.entity';
import { SrmBizTimeline } from './entities/srm-biz-timeline.entity';
import { SrmFeatureFlag } from './entities/srm-feature-flag.entity';
import { SrmReleaseVersion } from './entities/srm-release-version.entity';
import { SrmNotificationChannel } from './entities/srm-notification-channel.entity';
import { SrmNotificationLog } from './entities/srm-notification-log.entity';
import { SrmImportTemplate } from './entities/srm-import-template.entity';
import { SrmImportError } from './entities/srm-import-error.entity';
import { SrmDashboardPreference } from './entities/srm-dashboard-preference.entity';
import { SrmCurrency } from './entities/srm-currency.entity';
import { SrmExchangeRate } from './entities/srm-exchange-rate.entity';
import { SrmAiAlert } from './entities/srm-ai-alert.entity';
import { SrmPushDevice } from './entities/srm-push-device.entity';
import { SrmQueueMessage } from './entities/srm-queue-message.entity';
import { SrmPasswordResetToken } from './entities/srm-password-reset-token.entity';

// —— 新增业务扩展实体 ——
import { SrmSupplierApplication } from './entities/srm-supplier-application.entity';
import { SrmInspection } from './entities/srm-inspection.entity';
import { SrmInspectionItem } from './entities/srm-inspection-item.entity';
import { SrmAsn } from './entities/srm-asn.entity';
import { SrmAsnItem } from './entities/srm-asn-item.entity';
import { SrmWarehouse } from './entities/srm-warehouse.entity';
import { SrmWarehouseLocation } from './entities/srm-warehouse-location.entity';
import { SrmStockCount } from './entities/srm-stock-count.entity';
import { SrmStockCountItem } from './entities/srm-stock-count-item.entity';
import { SrmFrameworkAgreement } from './entities/srm-framework-agreement.entity';
import { SrmAgreementItem } from './entities/srm-agreement-item.entity';
import { SrmCallOffOrder } from './entities/srm-call-off-order.entity';
import { SrmRequestMerge } from './entities/srm-request-merge.entity';
import { SrmRequestMergeItem } from './entities/srm-request-merge-item.entity';
import { SrmContractSignature } from './entities/srm-contract-signature.entity';
import { SrmSupplierRisk } from './entities/srm-supplier-risk.entity';
import { SrmBlacklistAppeal } from './entities/srm-blacklist-appeal.entity';
import { SrmInvoiceOcr } from './entities/srm-invoice-ocr.entity';
import { SrmSupplierMessage } from './entities/srm-supplier-message.entity';
import { SrmSupplierDispute } from './entities/srm-supplier-dispute.entity';

import { SystemModule } from '../system/system.module';
import { AuthModule } from '../auth/auth.module';

const ENTITIES = [
  SrmSupplier,
  SrmSupplierQualification,
  SrmMaterial,
  SrmMaterialCategory,
  SrmPriceBook,
  SrmPurchaseRequest,
  SrmPurchaseRequestItem,
  SrmInquiry,
  SrmInquiryItem,
  SrmInquiryInvite,
  SrmQuote,
  SrmQuoteItem,
  SrmContract,
  SrmContractFile,
  SrmPurchaseOrder,
  SrmPurchaseOrderItem,
  SrmReceipt,
  SrmReceiptItem,
  SrmSupplierEvaluation,
  // 扩展
  SrmAttachment,
  SrmInventory,
  SrmInventoryTxn,
  SrmReturn,
  SrmReturnItem,
  SrmQualityIssue,
  SrmInvoice,
  SrmPayment,
  SrmReconciliation,
  SrmReconciliationItem,
  SrmThreeMatch,
  SrmPurchasePlan,
  SrmBudget,
  SrmQuoteRound,
  SrmAuction,
  SrmAuctionBid,
  SrmContractChange,
  SrmOrderChange,
  SrmFlowDefinition,
  SrmFlowNode,
  SrmFlowInstance,
  SrmFlowTask,
  SrmPriceRule,
  SrmIdempotency,
  SrmSupplierAccount,
  // 平台底座
  SrmTenant,
  SrmTenantUser,
  SrmBizTimeline,
  SrmFeatureFlag,
  SrmReleaseVersion,
  SrmNotificationChannel,
  SrmNotificationLog,
  SrmImportTemplate,
  SrmImportError,
  SrmDashboardPreference,
  SrmCurrency,
  SrmExchangeRate,
  SrmAiAlert,
  SrmPushDevice,
  SrmQueueMessage,
  SrmPasswordResetToken,
  // 新增业务扩展
  SrmSupplierApplication,
  SrmInspection,
  SrmInspectionItem,
  SrmAsn,
  SrmAsnItem,
  SrmWarehouse,
  SrmWarehouseLocation,
  SrmStockCount,
  SrmStockCountItem,
  SrmFrameworkAgreement,
  SrmAgreementItem,
  SrmCallOffOrder,
  SrmRequestMerge,
  SrmRequestMergeItem,
  SrmContractSignature,
  SrmSupplierRisk,
  SrmBlacklistAppeal,
  SrmInvoiceOcr,
  SrmSupplierMessage,
  SrmSupplierDispute,
];

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ...ENTITIES,
      SysUser,
      SysRole,
      SysUserRole,
      SysRoleMenu,
    ]),
    SystemModule,
    AuthModule,
  ],
  controllers: [
    SrmController,
    SourcingController,
    FulfillmentController,
    DashboardController,
    EvaluationController,
    FinanceController,
    InventoryController,
    PlanController,
    AuctionController,
    FlowController,
    AttachmentController,
    SupplierPortalController,
    SearchController,
    WorkbenchController,
    PlatformController,
    SupplierOnboardingController,
    InspectionController,
    AsnController,
    WarehouseController,
    FrameworkController,
    RequestMergeController,
    ContractLifecycleController,
    SupplierRiskController,
    InvoiceOcrController,
    SupplierCollabController,
    MobileController,
    AnalyticsController,
  ],
  providers: [
    SupplierService,
    MaterialService,
    PurchaseRequestService,
    InquiryService,
    ContractService,
    OrderService,
    ReceiptService,
    SrmDictService,
    NoGeneratorService,
    DataScopeService,
    DashboardService,
    EvaluationService,
    // 扩展服务
    FinanceService,
    InventoryService,
    ReturnService,
    PlanService,
    SavingService,
    PriceRuleService,
    AuctionService,
    ChangeService,
    FlowEngineService,
    AttachmentService,
    SupplierPortalService,
    SearchService,
    ScheduleService,
    WorkbenchService,
    TimelineService,
    FeatureFlagService,
    NotificationChannelService,
    ImportExportService,
    DashboardPreferenceService,
    CurrencyService,
    PushService,
    MentionService,
    AiAlertService,
    ScanService,
    SubmitGuardService,
    // 新增业务扩展服务
    SupplierOnboardingService,
    InspectionService,
    AsnService,
    WarehouseService,
    FrameworkService,
    RequestMergeService,
    ContractLifecycleService,
    SupplierRiskService,
    InvoiceOcrService,
    SupplierCollabService,
    MobileService,
    AnalyticsService,
  ],
  exports: [
    NoGeneratorService,
    DataScopeService,
    FlowEngineService,
    InventoryService,
    SavingService,
    PriceRuleService,
    TimelineService,
    WorkbenchService,
    SubmitGuardService,
    CurrencyService,
    PushService,
    MentionService,
    FeatureFlagService,
  ],
})
export class SrmModule {}

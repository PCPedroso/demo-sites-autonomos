export {
  auth,
  BOOTSTRAPPED_ADMIN_EMAILS,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
  type FirestoreErrorInfo,
} from './app';

export {
  formatGoogleSignInError,
  getCurrentIdToken,
  isBootstrappedAdminEmail,
  signInWithGoogle,
  signOutAdmin,
  signOutVisitor,
  subscribeAuthState,
  verifyAdminAuthorization,
} from './auth';

export {
  createVisitRecord,
  deleteVisitRecordsByIds,
  fetchDashboardVisits,
  saveTelemetryExclusions,
  subscribeTelemetryExclusions,
  type CreateVisitPayload,
} from './telemetryRepo';

export {
  addAuthorizedAdmin,
  appendThreadReply,
  createContactMessage,
  deleteContactMessage,
  removeAuthorizedAdmin,
  replyToContactThreadFromAdmin,
  saveContactPublicConfig,
  subscribeAuthorizedAdmins,
  subscribeContactMessages,
  subscribeContactPublicConfig,
  subscribeDirectThread,
  toggleAuthorizedAdminActive,
  updateContactMessage,
  type CreateContactPayload,
  type CreateContactResult,
} from './messagesRepo';

export {
  createOrToggleProjectShareLink,
  deleteProjectBriefing,
  fetchAuthenticatedStagingHtml,
  loadProjectBriefingDetails,
  provisionAdminStagingFolder,
  saveAdminProjectBriefing,
  saveClientProjectDraft,
  subscribeAllProjectRequests,
  subscribeStagingShareLink,
  subscribeUserProjectRequests,
  submitClientProjectRequest,
  submitClientProjectReview,
} from './projectsRepo';

export {
  adminApplyMonthlyCycleBatch,
  adminApplyMonthlyCycleConsumption,
  adminCancelReferral,
  adminMarkCommissionPaid,
  adminSetReferrerSiteStatus,
  adminValidateReferral,
  bindReferralAttributionForUser,
  ensureUserReferralProfile,
  hasOtherUidUsingCodeInBrowser,
  lookupReferralCode,
  markReferralBriefingSubmitted,
  redeemManualReferralCodeForUser,
  subscribeAllReferralLedger,
  subscribeAllReferralProfiles,
  subscribeAllReferrals,
  subscribeMyReceivedReferral,
  subscribeMyReferralLedger,
  subscribeMyReferralProfile,
  subscribeReferralsByReferrer,
  syncAdminClientSiteStatusFromProject,
  type BindAttributionOutcome,
} from './referralsRepo';

export {
  saveVoiceRuntimeConfig,
  subscribeVoiceRuntimeConfig,
} from './voiceConfigRepo';

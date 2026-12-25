// 0001_baseline - the tables of every model in models/ (what sequelize.sync used to create at every start).
// A NEW empty database runs this to get all its tables; an EXISTING database is recorded as having it already (utils/migrationRunner.js).
// Tables that exist in the shared database but have no model here (ai_*, kiosk_*, staff_assistance_requests) belong to other systems and are never touched.
export const description = 'create all model tables (baseline)';

export const up = async ({ sync, log }) => {
  await sync();
  log('tables created from the models');
};

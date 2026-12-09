// Fields that may leave this server. The token is deliberately excluded.
const PUBLIC_FIELDS = [
  'id', 'name', 'email', 'phone', 'address', 'postcode', 'propertyType',
  'service', 'bathroom', 'message', 'preferredDate', 'preferredTime',
  'timeline', 'timelineDetails', 'confirmed', 'confirmedAt',
  'emailOpened', 'emailOpenedAt', 'createdAt',
];

const publicConsultation = (consultation) =>
  Object.fromEntries(PUBLIC_FIELDS.map((field) => [field, consultation[field] ?? null]));

module.exports = publicConsultation;

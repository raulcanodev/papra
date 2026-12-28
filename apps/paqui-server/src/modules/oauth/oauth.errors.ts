import { createErrorFactory } from '../shared/errors/errors';

export const createOauthClientInvalidError = createErrorFactory({
  code: 'oauth.client_invalid',
  message: 'This app is not registered, or its return address is not the registered one. Start again from the app.',
  statusCode: 400,
});

export const createOauthRequestInvalidError = createErrorFactory({
  code: 'oauth.request_invalid',
  message: 'The connection request is not valid. Start again from the app.',
  statusCode: 400,
});

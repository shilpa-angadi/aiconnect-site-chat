# API tokens

The Lumen Notes API lets you read and write notes from your own scripts and tools.

## Who can use it

API tokens are available on the Plus and Team plans. They are not available on the free plan.

## Create a token

Go to Settings, then API, and click New token. Give it a name and a scope:

- Read: list and read notes and notebooks.
- Read and write: also create and edit notes.

Copy the token when it is shown; it is not shown again. Treat it like a password and never commit it to a
repository.

## Rate limit

The API allows 120 requests per minute per token. Beyond that it returns HTTP 429, and the response's
Retry-After header says how long to wait.

## Revoking

Delete a token from the same API settings page to revoke it at once. See Integrations for ready-made
connections that use the API for you.

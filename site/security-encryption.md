# Security and encryption

Lumen Notes encrypts your notes in transit and at rest. End-to-end encryption is available as an option
for notebooks that need it.

## End-to-end encryption

Turn on end-to-end encryption per notebook, from the notebook's settings. An encrypted notebook is
protected with AES-256, and the key is derived from a passphrase you set. The passphrase never leaves
your device, so Lumen Notes cannot read an encrypted notebook. This is sometimes called zero-knowledge.

## If you lose the passphrase

Because only you hold the passphrase, nobody can recover an encrypted notebook if you forget it, not even
Lumen Notes support. Store the passphrase somewhere safe.

## What is not encrypted end-to-end

Note titles in encrypted notebooks are encrypted, but notebook names are not, so they can appear in your
account overview. Non-encrypted notebooks are still encrypted in transit (TLS) and at rest on the server.

## Two-factor authentication

Protect the account itself with two-factor authentication from Settings, then Security. It supports
authenticator apps (TOTP).

typedef struct VaultSession VaultSession;
VaultSession *vault_provider_open(const char *root);
char *vault_provider_call(VaultSession *session, const char *input);
void vault_provider_release(char *text);
void vault_provider_close(VaultSession *session);

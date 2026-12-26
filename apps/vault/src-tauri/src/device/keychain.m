#import <Foundation/Foundation.h>
#import <LocalAuthentication/LocalAuthentication.h>
#import <Security/Security.h>

// Use only the data-protection Keychain. An unsigned development build without
// a matching access group must never silently create a file-based entry.
int vault_platform_key(uintptr_t window, int operation, const char *identifier,
                      int approval, uint8_t output[32], uint8_t *sealed) {
    @autoreleasepool {
        if (@available(macOS 10.15, *)) {
            LAContext *context = [LAContext new];
            if (operation == 0 && ![context canEvaluatePolicy:LAPolicyDeviceOwnerAuthentication error:nil]) {
                return 0;
            }
            NSMutableDictionary *query = [@{
                (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
                (__bridge id)kSecAttrService: @"app.rezics.vault.unlock",
                (__bridge id)kSecAttrAccount: [NSString stringWithUTF8String:identifier],
                (__bridge id)kSecUseDataProtectionKeychain: @YES,
                (__bridge id)kSecAttrSynchronizable: @NO
            } mutableCopy];
            if (operation == 0) {
                // Probe entitlements with a reserved, empty account.
                return SecItemCopyMatching((__bridge CFDictionaryRef)query, NULL) == errSecItemNotFound;
            }
            if (operation == 3) {
                OSStatus status = SecItemDelete((__bridge CFDictionaryRef)query);
                return status == errSecSuccess || status == errSecItemNotFound;
            }
            if (operation == 1 || operation == 4) {
                SecAccessControlRef control = SecAccessControlCreateWithFlags(
                    NULL, kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
                    kSecAccessControlUserPresence, NULL);
                if (!control) return 0;
                NSMutableDictionary *item = [query mutableCopy];
                item[(__bridge id)kSecAttrAccessControl] = CFBridgingRelease(control);
                NSMutableData *key = [NSMutableData dataWithLength:32];
                if (SecRandomCopyBytes(kSecRandomDefault, 32, key.mutableBytes) != errSecSuccess) return 0;
                item[(__bridge id)kSecValueData] = key;
                OSStatus status = SecItemAdd((__bridge CFDictionaryRef)item, NULL);
                if (status == errSecSuccess && operation == 4) [key getBytes:output length:32];
                [key resetBytesInRange:NSMakeRange(0, 32)];
                if (status != errSecSuccess) return 0;
                if (operation == 4) return 1;
            }
            context.localizedReason = approval ? @"Authorize Vault device approval" : @"Unlock Vault";
            query[(__bridge id)kSecUseAuthenticationContext] = context;
            query[(__bridge id)kSecReturnData] = @YES;
            CFTypeRef value = NULL;
            OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &value);
            [context invalidate];
            NSData *key = CFBridgingRelease(value);
            if (status != errSecSuccess || key.length != 32) return 0;
            [key getBytes:output length:32];
            return 1;
        }
        return 0;
    }
}

#import <AppKit/AppKit.h>

void vault_watch_lock(uintptr_t window, void (*locked)(void)) {
    void (^callback)(NSNotification *) = ^(NSNotification *event) { locked(); };
    [[NSDistributedNotificationCenter defaultCenter] addObserverForName:@"com.apple.screenIsLocked"
        object:nil queue:NSOperationQueue.mainQueue usingBlock:callback];
    NSNotificationCenter *center = NSWorkspace.sharedWorkspace.notificationCenter;
    for (NSString *name in @[NSWorkspaceScreensDidSleepNotification, NSWorkspaceSessionDidResignActiveNotification]) {
        [center addObserverForName:name object:nil queue:NSOperationQueue.mainQueue usingBlock:callback];
    }
}

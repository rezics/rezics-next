#import <Foundation/Foundation.h>

// A provider-enabled build must never silently start a second local profile
// when provisioning has omitted its app group.
int vault_shared_root(char *out, size_t size) {
    @autoreleasepool {
        NSString *group = [NSBundle.mainBundle objectForInfoDictionaryKey:@"VaultProviderGroup"];
        if (!group.length) return 0;
        NSURL *url = [NSFileManager.defaultManager containerURLForSecurityApplicationGroupIdentifier:group];
        if (!url || ![url getFileSystemRepresentation:out maxLength:size]) return -1;
        return 1;
    }
}

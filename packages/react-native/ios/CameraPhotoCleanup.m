#import <Foundation/Foundation.h>

// `DocumentCamera` photos live for one app run. Emptying the folder here, when the
// process loads, does not depend on the JavaScript camera module ever being required.
@interface TinyAeroNerCameraPhotoCleanup : NSObject
@end

@implementation TinyAeroNerCameraPhotoCleanup

+ (void)load {
  @autoreleasepool {
    NSString *caches = NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject;
    if (caches) {
      [NSFileManager.defaultManager removeItemAtPath:[caches stringByAppendingPathComponent:@"tiny-aero-ner-camera"]
                                               error:nil];
    }
  }
}

@end

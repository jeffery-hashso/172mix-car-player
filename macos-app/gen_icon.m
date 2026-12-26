#import <Cocoa/Cocoa.h>

// Generates a photorealistic 1024x1024 glossy macOS squircle app icon (172Mix Neon Vinyl Disc)
int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSString *outPath = (argc > 1) ? [NSString stringWithUTF8String:argv[1]] : @"AppIcon-1024.png";
        CGFloat size = 1024.0;
        NSBitmapImageRep *rep = [[NSBitmapImageRep alloc]
            initWithBitmapDataPlanes:NULL pixelsWide:(NSInteger)size pixelsHigh:(NSInteger)size
            bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO
            colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];

        [NSGraphicsContext saveGraphicsState];
        NSGraphicsContext *ctx = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
        [NSGraphicsContext setCurrentContext:ctx];
        CGContextRef cg = ctx.CGContext;

        CGFloat pad = 88.0;
        CGRect rect = CGRectMake(pad, pad, size - pad * 2.0, size - pad * 2.0);
        CGFloat radius = 192.0;
        CGPathRef squircle = CGPathCreateWithRoundedRect(rect, radius, radius, NULL);

        CGContextSaveGState(cg);
        CGContextSetShadowWithColor(cg, CGSizeMake(0, -18), 36, [NSColor colorWithCalibratedWhite:0 alpha:0.55].CGColor);
        CGContextAddPath(cg, squircle);
        CGContextSetFillColorWithColor(cg, [NSColor colorWithCalibratedRed:0.035 green:0.055 blue:0.11 alpha:1.0].CGColor);
        CGContextFillPath(cg);
        CGContextRestoreGState(cg);

        CGContextSaveGState(cg);
        CGContextAddPath(cg, squircle);
        CGContextClip(cg);

        CGColorSpaceRef cs = CGColorSpaceCreateDeviceRGB();

        NSArray *bgColors = @[
            (id)[NSColor colorWithCalibratedRed:0.06 green:0.11 blue:0.22 alpha:1.0].CGColor,
            (id)[NSColor colorWithCalibratedRed:0.025 green:0.045 blue:0.095 alpha:1.0].CGColor,
            (id)[NSColor colorWithCalibratedRed:0.09 green:0.03 blue:0.12 alpha:1.0].CGColor
        ];
        CGFloat bgLocs[] = {0.0, 0.52, 1.0};
        CGGradientRef bgGrad = CGGradientCreateWithColors(cs, (__bridge CFArrayRef)bgColors, bgLocs);
        CGContextDrawLinearGradient(cg, bgGrad, CGPointMake(CGRectGetMinX(rect), CGRectGetMaxY(rect)), CGPointMake(CGRectGetMaxX(rect), CGRectGetMinY(rect)), 0);
        CGGradientRelease(bgGrad);

        CGFloat gLocs[] = {0.0, 1.0};
        NSArray *cyanColors = @[
            (id)[NSColor colorWithCalibratedRed:0.0 green:0.90 blue:1.0 alpha:0.45].CGColor,
            (id)[NSColor colorWithCalibratedRed:0.0 green:0.90 blue:1.0 alpha:0.0].CGColor
        ];
        CGGradientRef cyanGlow = CGGradientCreateWithColors(cs, (__bridge CFArrayRef)cyanColors, gLocs);
        CGContextDrawRadialGradient(cg, cyanGlow, CGPointMake(310, 720), 10, CGPointMake(310, 720), 360, 0);
        CGGradientRelease(cyanGlow);

        NSArray *pinkColors = @[
            (id)[NSColor colorWithCalibratedRed:1.0 green:0.23 blue:0.60 alpha:0.42].CGColor,
            (id)[NSColor colorWithCalibratedRed:1.0 green:0.23 blue:0.60 alpha:0.0].CGColor
        ];
        CGGradientRef pinkGlow = CGGradientCreateWithColors(cs, (__bridge CFArrayRef)pinkColors, gLocs);
        CGContextDrawRadialGradient(cg, pinkGlow, CGPointMake(720, 310), 10, CGPointMake(720, 310), 350, 0);
        CGGradientRelease(pinkGlow);

        CGPoint center = CGPointMake(size / 2.0, size / 2.0);

        // Glowing progress halo ring
        CGContextSaveGState(cg);
        CGContextSetLineWidth(cg, 24.0);
        CGContextSetLineCap(cg, kCGLineCapRound);
        CGContextAddArc(cg, center.x, center.y, 336.0, 0, M_PI * 2.0, 0);
        CGContextSetStrokeColorWithColor(cg, [NSColor colorWithCalibratedRed:0.0 green:0.90 blue:1.0 alpha:0.22].CGColor);
        CGContextStrokePath(cg);

        CGContextAddArc(cg, center.x, center.y, 336.0, M_PI * 0.5, -M_PI * 1.12, 1);
        CGContextReplacePathWithStrokedPath(cg);
        CGContextClip(cg);
        NSArray *ringColors = @[
            (id)[NSColor colorWithCalibratedRed:0.0 green:0.90 blue:1.0 alpha:1.0].CGColor,
            (id)[NSColor colorWithCalibratedRed:1.0 green:0.23 blue:0.60 alpha:1.0].CGColor,
            (id)[NSColor colorWithCalibratedRed:0.96 green:0.82 blue:0.30 alpha:1.0].CGColor
        ];
        CGFloat ringLocs[] = {0.0, 0.55, 1.0};
        CGGradientRef ringGrad = CGGradientCreateWithColors(cs, (__bridge CFArrayRef)ringColors, ringLocs);
        CGContextDrawLinearGradient(cg, ringGrad, CGPointMake(170, 850), CGPointMake(850, 170), 0);
        CGGradientRelease(ringGrad);
        CGContextRestoreGState(cg);

        // Realistic dark vinyl disc
        CGFloat discR = 296.0;
        NSArray *discColors = @[
            (id)[NSColor colorWithCalibratedRed:0.16 green:0.20 blue:0.28 alpha:1.0].CGColor,
            (id)[NSColor colorWithCalibratedRed:0.06 green:0.08 blue:0.12 alpha:1.0].CGColor,
            (id)[NSColor colorWithCalibratedRed:0.03 green:0.04 blue:0.07 alpha:1.0].CGColor
        ];
        CGFloat discLocs[] = {0.0, 0.55, 1.0};
        CGGradientRef discGrad = CGGradientCreateWithColors(cs, (__bridge CFArrayRef)discColors, discLocs);
        CGContextSaveGState(cg);
        CGContextAddArc(cg, center.x, center.y, discR, 0, M_PI * 2.0, 0);
        CGContextClip(cg);
        CGContextDrawRadialGradient(cg, discGrad, CGPointMake(center.x - 60, center.y + 80), 12, center, discR, 0);
        CGGradientRelease(discGrad);

        for (CGFloat r = 132.0; r <= 282.0; r += 9.0) {
            CGContextAddArc(cg, center.x, center.y, r, 0, M_PI * 2.0, 0);
            CGContextSetStrokeColorWithColor(cg, [NSColor colorWithCalibratedWhite:1.0 alpha:0.065].CGColor);
            CGContextSetLineWidth(cg, 1.8);
            CGContextStrokePath(cg);
        }

        NSArray *sheenColors = @[
            (id)[NSColor colorWithCalibratedWhite:1.0 alpha:0.0].CGColor,
            (id)[NSColor colorWithCalibratedWhite:1.0 alpha:0.16].CGColor,
            (id)[NSColor colorWithCalibratedWhite:1.0 alpha:0.0].CGColor
        ];
        CGFloat sheenLocs[] = {0.0, 0.5, 1.0};
        CGGradientRef sheen = CGGradientCreateWithColors(cs, (__bridge CFArrayRef)sheenColors, sheenLocs);
        CGContextDrawLinearGradient(cg, sheen, CGPointMake(240, 800), CGPointMake(780, 240), 0);
        CGGradientRelease(sheen);
        CGContextRestoreGState(cg);

        // Chrome rim
        CGContextAddArc(cg, center.x, center.y, discR, 0, M_PI * 2.0, 0);
        CGContextSetStrokeColorWithColor(cg, [NSColor colorWithCalibratedWhite:1.0 alpha:0.28].CGColor);
        CGContextSetLineWidth(cg, 4.0);
        CGContextStrokePath(cg);

        // Center DJ label
        CGFloat labelR = 114.0;
        NSArray *lblColors = @[
            (id)[NSColor colorWithCalibratedRed:0.0 green:0.90 blue:1.0 alpha:1.0].CGColor,
            (id)[NSColor colorWithCalibratedRed:0.31 green:0.55 blue:1.0 alpha:1.0].CGColor,
            (id)[NSColor colorWithCalibratedRed:1.0 green:0.23 blue:0.60 alpha:1.0].CGColor
        ];
        CGFloat lblLocs[] = {0.0, 0.48, 1.0};
        CGGradientRef lblGrad = CGGradientCreateWithColors(cs, (__bridge CFArrayRef)lblColors, lblLocs);
        CGContextSaveGState(cg);
        CGContextAddArc(cg, center.x, center.y, labelR, 0, M_PI * 2.0, 0);
        CGContextClip(cg);
        CGContextDrawLinearGradient(cg, lblGrad, CGPointMake(center.x - labelR, center.y + labelR), CGPointMake(center.x + labelR, center.y - labelR), 0);
        CGGradientRelease(lblGrad);
        CGContextRestoreGState(cg);

        // Center typography
        NSMutableParagraphStyle *para = [[NSMutableParagraphStyle alloc] init];
        para.alignment = NSTextAlignmentCenter;
        NSDictionary *attrs = @{
            NSFontAttributeName: [NSFont systemFontOfSize:74 weight:NSFontWeightBlack],
            NSForegroundColorAttributeName: [NSColor colorWithCalibratedRed:0.03 green:0.07 blue:0.13 alpha:0.92],
            NSParagraphStyleAttributeName: para
        };
        [@"172" drawInRect:NSMakeRect(center.x - 100, center.y + 8, 200, 86) withAttributes:attrs];

        NSDictionary *subAttrs = @{
            NSFontAttributeName: [NSFont systemFontOfSize:34 weight:NSFontWeightHeavy],
            NSForegroundColorAttributeName: [NSColor colorWithCalibratedWhite:1.0 alpha:0.95],
            NSParagraphStyleAttributeName: para
        };
        [@"MIX" drawInRect:NSMakeRect(center.x - 100, center.y - 84, 200, 46) withAttributes:subAttrs];

        // Gold spindle
        CGContextAddArc(cg, center.x, center.y, 22.0, 0, M_PI * 2.0, 0);
        CGContextSetFillColorWithColor(cg, [NSColor colorWithCalibratedRed:0.04 green:0.05 blue:0.08 alpha:1.0].CGColor);
        CGContextFillPath(cg);
        CGContextAddArc(cg, center.x, center.y, 22.0, 0, M_PI * 2.0, 0);
        CGContextSetStrokeColorWithColor(cg, [NSColor colorWithCalibratedRed:0.98 green:0.84 blue:0.34 alpha:1.0].CGColor);
        CGContextSetLineWidth(cg, 6.0);
        CGContextStrokePath(cg);

        // Subtle glass rim
        CGContextAddPath(cg, squircle);
        CGContextSetStrokeColorWithColor(cg, [NSColor colorWithCalibratedWhite:1.0 alpha:0.24].CGColor);
        CGContextSetLineWidth(cg, 5.0);
        CGContextStrokePath(cg);

        CGColorSpaceRelease(cs);
        CGPathRelease(squircle);
        CGContextRestoreGState(cg);
        [NSGraphicsContext restoreGraphicsState];

        NSData *png = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
        [png writeToFile:outPath atomically:YES];
        printf("Icon rendered -> %s\n", outPath.UTF8String);
    }
    return 0;
}

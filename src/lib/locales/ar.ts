import type { MessageKey } from './en.ts';

/** Arabic UI copy. Keys mirror `en.ts`; plural keys use CLDR categories. */
export const ar = {
  'common.untitled': '(بدون عنوان)',

  'app.home': 'الصفحة الرئيسية لـ Indie Shelf',
  'app.tagline': 'قارئ ويب مستقل',
  'app.updated': 'آخر تحديث {date}',
  'app.blogsToggle': 'المدونات',
  'app.blogsToggleHide': 'إخفاء المدونات',
  'app.themeLight': 'استخدام الفاتح',
  'app.themeDark': 'استخدام الداكن',
  'app.switchTo': 'التبديل إلى {language}',
  'app.skip': 'انتقل إلى قائمة القراءة',

  'sidebar.heading': 'المدونات',
  'sidebar.close': 'إغلاق المدونات',
  'sidebar.filterLabel': 'تصفية المدونات حسب الاسم أو الموقع',
  'sidebar.filterPlaceholder': 'تصفية المدونات…',
  'sidebar.legend': 'الأحدث أولًا. تعرض الشارات عدد المقالات المنشورة اليوم (UTC).',
  'sidebar.navLabel': 'كل المدونات',
  'sidebar.empty': 'لا توجد مدونات تطابق هذا التصفية.',
  'sidebar.loading': 'جارٍ تحميل المدونات…',
  'sidebar.loadError': 'تعذّر تحميل قائمة المدونات.',
  'sidebar.browseAll': 'تصفح كل المدونات',
  'sidebar.noscript':
    'JavaScript معطّل. تظل روابط المدونات والمقالات تعمل كالمعتاد، لكن البحث وتبديل المظهر ولوحة القراءة غير متاحة.',
  'sidebar.countBlogs.zero': 'لا مدونات',
  'sidebar.countBlogs.one': 'مدونة واحدة',
  'sidebar.countBlogs.two': 'مدونتان',
  'sidebar.countBlogs.few': '{count} مدونات',
  'sidebar.countBlogs.many': '{count} مدونة',
  'sidebar.countBlogs.other': '{count} مدونة',
  'sidebar.countFiltered.zero': 'لا مدونات',
  'sidebar.countFiltered.one': '{shown} من مدونة واحدة',
  'sidebar.countFiltered.two': '{shown} من مدونتين',
  'sidebar.countFiltered.few': '{shown} من {count} مدونات',
  'sidebar.countFiltered.many': '{shown} من {count} مدونة',
  'sidebar.countFiltered.other': '{shown} من {count} مدونة',
  'sidebar.today.zero': 'لا مقالات منشورة اليوم (UTC)',
  'sidebar.today.one': 'مقالة واحدة منشورة اليوم (UTC)',
  'sidebar.today.two': 'مقالتان منشورتان اليوم (UTC)',
  'sidebar.today.few': '{count} مقالات منشورة اليوم (UTC)',
  'sidebar.today.many': '{count} مقالة منشورة اليوم (UTC)',
  'sidebar.today.other': '{count} مقالة منشورة اليوم (UTC)',

  'home.eyebrow': 'الإصدار اليومي',
  'home.heading': 'أحدث المقالات',
  'home.sub': 'قصة من كل زاوية من الويب الشخصي، تُحدَّث مرتين يوميًا.',
  'home.searchLabel': 'ابحث في المقالات بالعنوان أو اسم المدونة أو المضيف',
  'home.searchRegion': 'البحث في المقالات',
  'home.searchPlaceholder': 'ابحث في العناوين والمدونات والمضيفين…',
  'home.clear': 'مسح',
  'home.clearLabel': 'مسح البحث',
  'home.empty': 'لا توجد مقالات تطابق هذه المرشحات.',
  'home.listLabel': 'أحدث المقالات',
  'home.count.zero': 'لا مقالات',
  'home.count.one': 'مقالة واحدة',
  'home.count.two': 'مقالتان',
  'home.count.few': '{count} مقالات',
  'home.count.many': '{count} مقالة',
  'home.count.other': '{count} مقالة',

  'account.home.title': '{account} · Indie Shelf',
  'account.home.description.zero':
    'أحدث القصص من لا مدونات شخصية في {account}، تُحدَّث مرتين يوميًا.',
  'account.home.description.one':
    'أحدث القصص من مدونة شخصية واحدة في {account}، تُحدَّث مرتين يوميًا.',
  'account.home.description.two':
    'أحدث القصص من مدونتين شخصيتين في {account}، تُحدَّث مرتين يوميًا.',
  'account.home.description.few':
    'أحدث القصص من {count} مدونات شخصية في {account}، تُحدَّث مرتين يوميًا.',
  'account.home.description.many':
    'أحدث القصص من {count} مدونة شخصية في {account}، تُحدَّث مرتين يوميًا.',
  'account.home.description.other':
    'أحدث القصص من {count} مدونة شخصية في {account}، تُحدَّث مرتين يوميًا.',
  'account.switchLabel': 'تبديل المجموعة. الحالية: {account}',
  'account.switchEyebrow': 'المجموعة',
  'account.menuLabel': 'اختر مجموعة',

  'directory.title': 'مدونات {account} · Indie Shelf',
  'directory.description':
    'تصفح كل مدونات {account} على Indie Shelf، الأحدث أولًا، واختر مدونة لبدء القراءة.',
  'directory.eyebrow': 'دليل المدونات',
  'directory.heading': 'كل المدونات',
  'directory.sub':
    'كل مدونات هذه المجموعة، الأحدث أولًا. اختر مدونة من الدليل لبدء القراءة، أو عد إلى أحدث المقالات.',

  'blog.back': 'كل أحدث المقالات',
  'blog.eyebrow': 'خلاصة المدونة',
  'blog.siteLabel': 'الموقع:',
  'blog.siteFallback': 'زيارة الموقع',
  'blog.feedLabel': 'الخلاصة:',
  'blog.itemCount.zero': 'لا عناصر في هذه الخلاصة',
  'blog.itemCount.one': 'عنصر واحد في هذه الخلاصة',
  'blog.itemCount.two': 'عنصران في هذه الخلاصة',
  'blog.itemCount.few': '{count} عناصر في هذه الخلاصة',
  'blog.itemCount.many': '{count} عنصرًا في هذه الخلاصة',
  'blog.itemCount.other': '{count} عنصر في هذه الخلاصة',
  'blog.listLabel': 'عناصر الخلاصة',
  'blog.empty': 'لا توجد عناصر متاحة لهذه الخلاصة الآن.',
  'blog.siteFallbackHost': 'هذا الموقع',

  'account.blog.title': '{blog} · {account} · Indie Shelf',
  'account.blog.description.zero': 'لا مقالات من {host} في {account}، جُمعت بواسطة Indie Shelf.',
  'account.blog.description.one': 'مقالة واحدة من {host} في {account}، جُمعت بواسطة Indie Shelf.',
  'account.blog.description.two': 'مقالتان من {host} في {account}، جُمعتا بواسطة Indie Shelf.',
  'account.blog.description.few': '{count} مقالات من {host} في {account}، جُمعت بواسطة Indie Shelf.',
  'account.blog.description.many': '{count} مقالة من {host} في {account}، جُمعت بواسطة Indie Shelf.',
  'account.blog.description.other':
    '{count} مقالة من {host} في {account}، جُمعت بواسطة Indie Shelf.',

  'notFound.title': 'الصفحة غير موجودة · Indie Shelf',
  'notFound.heading': 'هذه الصفحة ليست على الرف',
  'notFound.body':
    'الصفحة التي طلبتها غير موجودة، أو انتقلت عند إعادة بناء الرف. ابدأ من جديد من الصفحة الرئيسية لإحدى المجموعات:',
  'notFound.accountHome': 'الصفحة الرئيسية لـ {account}',

  'footer.note': 'غرفة قراءة يومية للويب المستقل. تُحفظ المقالات بواسطة قارئ Miniflux مستضاف ذاتيًا.',
  'footer.updated': 'آخر تحديث {date}.',
  'footer.fontBefore': 'مضبوط بخط ',
  'footer.fontName': 'Noto Naskh Arabic',
  'footer.fontAfter': '، رخصة SIL OFL 1.1.',

  'reader.article': 'مقالة',
  'reader.articleText': 'نص المقال',
  'reader.eyebrow': 'قراءة',
  'reader.close': 'إغلاق المقالة',
  'reader.loading': 'جارٍ تحميل المقالة كاملة…',
  'reader.loadingStatus': 'جارٍ تحميل المقالة كاملة.',
  'reader.loadedStatus': 'تم تحميل المقالة كاملة.',
  'reader.unavailableHead': 'النص الكامل غير متاح',
  'reader.unavailableStatus': 'النص الكامل للمقالة غير متاح هنا.',
  'reader.emptyReason': 'حفظ Miniflux نصًا فارغًا لهذه المقالة. افتح الأصل لمتابعة القراءة.',
  'reader.blankReason':
    'لا تحتوي هذه المقالة على نص أو صور قابلة للعرض هنا. افتح الأصل لمتابعة القراءة.',
  'reader.noBlogReason':
    'هذه المقالة غير مرتبطة بخلاصة مدونة محفوظة، لذا نصها الكامل غير متاح هنا.',
  'reader.missingReason':
    'لم يحفظ Miniflux نص هذه المقالة، أو لم يُجلب بعد. افتح الأصل لمتابعة القراءة.',
  'reader.truncatedNotice': 'هذه المقالة طويلة جدًا، لذا يُعرض هنا الجزء الأول منها فقط.',
  'reader.truncatedStatus': 'تم تحميل المقالة. يُعرض الجزء الأول فقط لأن المقالة طويلة جدًا.',
  'reader.footNote': 'قراءة محتوى خلاصة محفوظ',
  'reader.openOriginal': 'فتح المقالة الأصلية',
} satisfies Record<MessageKey, string>;

import { Injectable } from '@nestjs/common';
import { DICT } from '../../common/constants';

/** 字典服务：给前端下拉框提供中英映射 */
@Injectable()
export class SrmDictService {
  all() {
    return {
      supplierLevel: DICT.supplierLevel,
      supplierStatus: DICT.supplierStatus,
      requestStatus: DICT.requestStatus,
      inquiryStatus: DICT.inquiryStatus,
      contractStatus: DICT.contractStatus,
      orderStatus: DICT.orderStatus,
      quoteSource: DICT.quoteSource,
      materialType: {
        RAW: '原材料',
        FINISHED: '成品',
        PACKAGING: '包装材料',
        CONSUMABLE: '耗材',
      },
      priceBookStatus: {
        NOT_EFFECTIVE: '未生效',
        EFFECTIVE: '生效中',
        EXPIRING: '即将到期',
        EXPIRED: '已到期',
      },
    };
  }
}

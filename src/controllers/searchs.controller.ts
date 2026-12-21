import { Request, Response } from 'express'
import { searchquery } from '~/models/requests/Search.request'
import searchService from '~/services/searchs.services'

// export const searchController = async (req: Request<any, any, any, searchquery>, res: Response) => {
//   const limit = Number(req.query.limit)
//   const content = req.query.content
//   const media_type = req.query.media_type
//   const page = Number(req.query.page)
//   const people_follow = req.query.people_follow
//   const user_id = req.decoded_authorization?.user_id as string
//   const { tweets, total } = await searchService.search({ limit, content, page, user_id, media_type, people_follow })
//   // return res.json({
//   //   message: 'search SuccessFully',
//   //   result: result
//   // })
//   return res.json({
//     message: 'search SuccessFully',
//     Search: tweets,
//     page: page,
//     limit: limit,
//     media_type: media_type,
//     total_page: Math.ceil(total / limit)
//   })
// }
export const searchController = async (req: Request<any, any, any, searchquery>, res: Response) => {
  const limit = Number(req.query.limit)
  const content = req.query.content
  const media_type = req.query.media_type
  const page = Number(req.query.page)
  const people_follow = req.query.people_follow
  const user_id = req.decoded_authorization?.user_id as string
  const { tweets, total } = await searchService.search({ limit, content, page, user_id, media_type, people_follow })

  return res.json({
    message: 'search SuccessFully',
    result: {
      tweets,
      limit,
      page,
      total,
      total_page: Math.ceil(total / limit)
    }
  })
}
export const searchHashtagsController = async (req: Request, res: Response) => {
  const { q } = req.query
  const result = await searchService.searchHashtags(q as string)
  return res.json({
    message: 'search hashtags SuccessFully',
    result
  })
}
